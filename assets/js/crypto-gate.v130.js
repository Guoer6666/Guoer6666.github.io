/* 过儿的工作台 · 数据访问密码门（crypto-gate.js）
 * 设计原则：
 *  - 口令【绝不】写入本文件/仓库，只由用户登录框输入，驻留内存。
 *  - 与 encrypt_reports.py 格式对齐：密文文件 = salt(16) + iv(12) + ciphertext(含GCM tag)。
 *  - 密钥 = PBKDF2(口令, salt, SHA-256, 100000) -> 32B；AES-GCM 256 解密。
 *  - 零侵入：monkey-patch window.fetch，app.js 与各视图一行不改。
 *  - 时序：app.js 初次 fetch 在口令未输入时进入 pending 队列，用户输入后统一重放。
 *  - 记住登录：解锁成功后把口令写入 localStorage，下次打开自动解密，无需重复输入。
 *    （仅本机浏览器生效；换设备/改口令后点右下角「退出登录」即可清除。）
 */
(function () {
  'use strict';
  var REPORTS = '/api/reports/';
  var PROBE = '/api/reports/gate_probe.json.enc';   // 极小探测文件(~44B)，手机自动解锁快且稳
  var LS_KEY = 'wbGatePw';           // 记住登录：本地存储的口令
  var GATE_KEY = null;
  var pending = [];
  var autoing = false;               // 自动登录进行中（避免闪烁登录框）
  var realFetch = window.fetch ? window.fetch.bind(window) : null;
  var ready = false;

  // 标准化路径：./api/reports/... -> /api/reports/...
  function normalizeReportsUrl(url) {
    if (url.indexOf('./api/reports/') === 0) return url.slice(1); // 去掉前面的 '.'
    return url;
  }

  // 把明文 URL 转为 .enc URL，正确处理 ?ts / ?_ 等查询参数：
  // /api/reports/xxx.json?ts=123 -> /api/reports/xxx.json.enc?ts=123
  function toEncUrl(url) {
    var u = normalizeReportsUrl(url);
    if (u.indexOf(REPORTS) !== 0) return url;
    if (u.indexOf('.enc') >= 0) return url;          // 已经是密文，不再重复
    var q = '';
    var qi = u.indexOf('?');
    if (qi >= 0) { q = u.slice(qi); u = u.slice(0, qi); }
    var hi = u.indexOf('#');
    if (hi >= 0) { q = u.slice(hi) + q; u = u.slice(0, hi); } // hash 也保留
    return u + '.enc' + q;
  }

  function shouldIntercept(url) {
    var u = normalizeReportsUrl(url);
    return u.indexOf(REPORTS) === 0 && u.indexOf('.enc') < 0;
  }

  // iOS WebView 会强缓存 .enc 响应（口令换了/文件更新了仍拿旧密文 → 解密失败/加载失败）。
  // 所有加密请求统一加时间戳 + cache:no-store，强制回源拿最新密文（2026-12-18 修复）。
  function encFetch(u, opts) {
    var o = {};
    if (opts && typeof opts === 'object') { for (var k in opts) { o[k] = opts[k]; } }
    o.cache = 'no-store';
    var sep = u.indexOf('?') >= 0 ? '&' : '?';
    return realFetch(u + sep + '_cb=' + Date.now(), o);
  }

  // ---- DOM 就绪保护：head 中加载时 body 可能还不存在 ----
  function onBodyReady(fn) {
    if (document.body) { fn(); return; }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      // DOMContentLoaded 已错过，用轮询兜底（极少发生）
      var t = setInterval(function () {
        if (document.body) { clearInterval(t); fn(); }
      }, 10);
    }
  }

  // ---- 注入样式 + 登录遮罩 ----
  var style, mask, logoutBtn, input, errEl;
  function showGate(msg) {
    if (!mask) return;
    mask.style.display = 'flex';
    if (msg) errEl.textContent = msg;
  }
  function hideGate() {
    if (!mask) return;
    mask.style.display = 'none';
    if (logoutBtn) logoutBtn.style.display = 'block';
  }

  function injectGate() {
    if (ready) return;
    ready = true;
    var css = [
      '#wbGateMask{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;',
      'justify-content:center;background:rgba(18,18,28,.92);font-family:-apple-system,',
      'Segoe UI,Roboto,sans-serif;}',
      '#wbGateCard{width:320px;max-width:86vw;background:#fff;border-radius:16px;padding:26px 22px;',
      'box-shadow:0 16px 48px rgba(0,0,0,.35);text-align:center;}',
      '#wbGateCard h2{margin:0 0 6px;font-size:18px;color:#222;}',
      '#wbGateCard p{margin:0 0 16px;font-size:13px;color:#888;line-height:1.5;}',
      '#wbGateInput{width:100%;box-sizing:border-box;padding:11px 12px;font-size:16px;border:1px solid #ddd;',
      'border-radius:9px;outline:none;margin-bottom:12px;}',
      '#wbGateInput:focus{border-color:#ff7fa6;}',
      '#wbGateBtn{width:100%;padding:11px 0;font-size:15px;color:#fff;background:#ff7fa6;border:none;',
      'border-radius:9px;cursor:pointer;font-weight:600;}',
      '#wbGateBtn:active{background:#ec6b94;}',
      '#wbGateErr{color:#e23b3b;font-size:12px;min-height:16px;margin-top:8px;}',
      '#wbGateLogout{position:fixed;right:12px;bottom:12px;z-index:99998;display:none;',
      'padding:7px 12px;font-size:12px;color:#fff;background:rgba(40,40,56,.82);border:none;',
      'border-radius:8px;cursor:pointer;font-family:-apple-system,Segoe UI,Roboto,sans-serif;}',
      '#wbGateLogout:active{background:rgba(40,40,56,1);}'
    ].join('');
    style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    mask = document.createElement('div');
    mask.id = 'wbGateMask';
    mask.innerHTML =
      '<div id="wbGateCard">' +
        '<h2>过儿的工作台</h2>' +
        '<p>数据已加密，请输入访问口令</p>' +
        '<input id="wbGateInput" type="password" inputmode="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="访问口令" />' +
        '<button id="wbGateBtn">进入</button>' +
        '<div id="wbGateErr"></div>' +
      '</div>';
    document.body.appendChild(mask);

    // 退出登录按钮（解锁后显示）：清除本地记住的口令并刷新回登录框
    logoutBtn = document.createElement('button');
    logoutBtn.id = 'wbGateLogout';
    logoutBtn.textContent = '退出登录';
    logoutBtn.addEventListener('click', function () {
      try { localStorage.removeItem(LS_KEY); } catch (e) {}
      location.reload();
    });
    document.body.appendChild(logoutBtn);

    input = mask.querySelector('#wbGateInput');
    errEl = mask.querySelector('#wbGateErr');

    function submit() { unlock(input.value); }
    var btn = mask.querySelector('#wbGateBtn');
    /* iOS WebView：touchend 里直接提交（preventDefault 防重复 click），
       避免 click 被键盘弹出/布局变化吞掉 —— 修复"进入键不灵敏"。 */
    btn.addEventListener('touchend', function (e) { e.preventDefault(); submit(); });
    btn.addEventListener('click', submit);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    /* iOS WebView：程序化 focus() 不会弹软键盘（却显示粉色假聚焦边框）。
       必须在真实用户手势同步栈里 focus。注意点"进入"按钮时绝不 focus，
       否则键盘弹出+布局变化会吞掉提交。 */
    function focusByGesture() { try { input.focus(); } catch (e) {} }
    input.addEventListener('click', focusByGesture);
    mask.querySelector('#wbGateCard').addEventListener('click', function (e) {
      if (e.target !== btn && e.target !== input) focusByGesture();  // 仅点卡片空白处唤起键盘
    });
  }

  function deriveKey(pw, salt) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pw),
      { name: 'PBKDF2' }, false, ['deriveKey']).then(function (mat) {
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: salt, iterations: 100000, hash: 'SHA-256' },
        mat, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    });
  }
  function decryptBuf(buf, pw) {
    var salt = new Uint8Array(buf.slice(0, 16));
    var iv = new Uint8Array(buf.slice(16, 28));
    var ct = buf.slice(28);
    return deriveKey(pw, salt).then(function (key) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct);
    }).then(function (plain) {
      return new TextDecoder().decode(plain);
    });
  }

  function gated(url, opts) {
    if (GATE_KEY && shouldIntercept(url)) {
      return encFetch(toEncUrl(url), opts).then(function (res) {
        if (!res.ok) return res;
        return res.arrayBuffer().then(function (buf) {
          return decryptBuf(buf, GATE_KEY).then(function (text) {
            return new Response(text, {
              status: res.status, statusText: res.statusText,
              headers: new Headers({ 'Content-Type': 'application/json; charset=utf-8' })
            });
          });
        });
      });
    }
    return realFetch(url, opts);
  }

  // ---- 安装 fetch 拦截：立即生效，不依赖 DOM ----
  if (realFetch) {
    window.fetch = function (u, o) {
      var url = (typeof u === 'string') ? u : (u && u.url) || '';
      if (shouldIntercept(url) && !GATE_KEY) {
        return new Promise(function (resolve, reject) {
          pending.push({ url: url, opts: o, resolve: resolve, reject: reject });
          // DOM 就绪后再显示登录框；若还没 ready，injectGate 会负责启动
          if (!autoing) {
            if (ready) showGate();
            else onBodyReady(function () { injectGate(); showGate(); });
          }
        });
      }
      return gated(url, o);
    };
  }

  function unlock(pw, remember) {
    if (!pw) { showGate('请输入口令'); return; }
    encFetch(PROBE).then(function (r) {
      if (!r.ok) throw new Error('probe failed: ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      return decryptBuf(buf, pw); // 仅验证口令能否解密
    }).then(function () {
      GATE_KEY = pw;
      if (remember !== false) {
        try { localStorage.setItem(LS_KEY, pw); } catch (e) {}
      }
      hideGate();
      var items = pending.splice(0);
      items.forEach(function (it) {
        gated(it.url, it.opts).then(it.resolve).catch(it.reject);
      });
    }).catch(function (err) {
      /* 关键修复（2026-12-19）：旧版在这里无条件 removeItem(localStorage)，
         手机网络一抖探测失败就把记住的口令删掉 → 每次打开都要重新输入。
         现在：网络/探测失败【绝不删口令】，并把已存口令填回输入框，用户点"进入"即可重试。 */
      var wasAuto = autoing;
      autoing = false;
      var msg = String((err && err.message) || '');
      var networkFail = msg.indexOf('probe failed') >= 0 || /fetch|network|timeout|abort/i.test(msg);
      if (networkFail) {
        var savedPw = null;
        try { savedPw = localStorage.getItem(LS_KEY); } catch (e) {}
        if (savedPw && input) input.value = savedPw;   // 一键重试，无需重新输入
        showGate('网络不稳，请点「进入」重试');
      } else if (wasAuto) {
        // 自动解锁用的口令已失效（用户改过口令）：此时才清除，让用户重新输入
        try { localStorage.removeItem(LS_KEY); } catch (e) {}
        showGate('口令已变更，请重新输入');
      } else {
        showGate('口令错误，请重试');   // 手动输错：保留原有正确口令
      }
    });
  }
  window.__wbGateUnlock = unlock;

  // ---- 启动：DOM 就绪后再创建登录框 ----
  onBodyReady(function () {
    injectGate();
    var saved = null;
    try { saved = localStorage.getItem(LS_KEY); } catch (e) {}
    if (saved) {
      autoing = true;
      unlock(saved, true);   // 成功则直接进；失败则清本地并弹出登录框
    } else {
      showGate();
    }
  });
})();
