/* ============================================================
   views-verify.js · 实盘每日记录 · 长期命中率跟踪 + 交易台账
   ------------------------------------------------------------
   读 /api/reports/verify_ledger.json（build_ledger.py 拼装的结构化台账）
   展示：累计战绩 → 买卖规则 → 昨天买入(持仓中) → 今天待执行 → 历史已了结
   每只票展示完整闭环：买入价 → 卖出价 → 收益率 + 止损/达标判定
   ============================================================ */
V.verify = (() => {

  const TS = () => '?ts=' + Date.now();

  /* 板块标签（按代码前缀，中性提示，不改打分逻辑） */
  function boardInfo(code) {
    const c = (code || '').toString();
    if (/^(688|689)/.test(c)) return { label: '科创' };
    if (/^(8|4|920)/.test(c)) return { label: '北交' };
    if (/^(300|301)/.test(c)) return { label: '创业' };
    return { label: '主板' };
  }
  function boardBadge(code) {
    const b = boardInfo(code);
    return '<span class="ps-board" title="所属板块：' + b.label + '">' + b.label + '</span>';
  }

  /* 相对日期词 */
  const relDay = s => {
    if (!s || s.length < 10) return s || '';
    const t = (_today || new Date().toISOString().slice(0, 10));
    const d1 = new Date(s.slice(0, 10).replace(/-/g, '/'));
    const d0 = new Date(t.replace(/-/g, '/'));
    const diff = Math.round((d1 - d0) / 86400000);
    if (diff === 0) return '今天';
    if (diff === -1) return '昨天';
    if (diff === -2) return '前天';
    if (diff === 1) return '明天';
    if (diff === 2) return '后天';
    return (d1.getMonth() + 1) + '/' + d1.getDate() + '(' + ['日','一','二','三','四','五','六'][d1.getDay()] + ')';
  };

  const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const fmtD = s => {
    if (!s || s.length < 10) return s || '';
    const d = new Date(s.slice(0, 10).replace(/-/g, '/'));
    return (d.getMonth() + 1) + '/' + d.getDate() + '(' + WD[d.getDay()] + ')';
  };
  const f2 = v => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(2);
  const pctS = v => (v == null || !isFinite(v)) ? '—' : (v >= 0 ? '+' : '') + (v * 100).toFixed(2) + '%';
  const pctP = v => (v == null || !isFinite(v)) ? '—' : (v * 100).toFixed(1) + '%';
  const dirCls = v => (v == null || !isFinite(v)) ? '' : (v > 0 ? 'm26-c-up' : v < 0 ? 'm26-c-down' : '');

  /* 涨跌幅：当日收盘 vs 信号日收盘 */
  const dayChg = r => {
    const c = parseFloat(r.close), s = parseFloat(r.sigClose);
    if (!isFinite(c) || !isFinite(s) || s === 0) return { v: '—', cls: '' };
    const v = (c / s - 1);
    return { v: pctS(v), cls: dirCls(v) };
  };

  /* 单只票完整卡片：行情全貌 + 买入判定 + 收益闭环 */
  function card(r, i) {
    const bought = r.status === 'OK';
    const retTxt = (r.ret == null) ? '—' : pctS(r.ret);
    const sold = r.exit_state === '已卖出';
    const dc = dayChg(r);

    /* 状态徽章 */
    let badge, badgeCls, why;
    if (bought) {
      if (sold) {
        const rp = r.exit_reason === '止损' ? '止损卖出' : r.exit_reason === '达标' ? '达标卖出' : '收盘卖出';
        badge = fmtD(r.exit_date) + ' ' + rp + (r.exit_price != null ? ' @' + f2(r.exit_price) : '');
        badgeCls = r.exit_reason === '止损' ? 'lg-skip' : 'lg-buy';
        why = f2(r.open) + ' → ' + (r.exit_price != null ? f2(r.exit_price) : '—') + '　收益 <b class="' + dirCls(r.ret) + '">' + retTxt + '</b>';
      } else {
        badge = '持仓中 · ' + fmtD(r.exit_date || '') + ' 可卖';
        badgeCls = 'lg-hold';
        why = f2(r.open) + ' → ' + f2(r.close) + '　浮动 <b class="' + dirCls(r.ret) + '">' + retTxt + '</b>';
      }
    } else if (r.status === '未触发') {
      badge = '未买入 · 高开超限'; badgeCls = 'lg-skip';
      why = f2(r.open) + ' > ' + f2(r.buyLimit) + '（超' + ((r.open/r.buyLimit-1)*100).toFixed(1) + '%）按纪律放弃';
    } else if (r.status === '破位回避') {
      badge = '未买入 · 开盘破位'; badgeCls = 'lg-skip';
      why = f2(r.open) + ' ≤ ' + f2(r.stopLoss) + '（低' + ((1-r.open/r.stopLoss)*100).toFixed(1) + '%）直接破位不开仓';
    } else {
      badge = r.status || '数据缺失'; badgeCls = 'lg-skip'; why = '无有效行情数据';
    }

    const slS = r.touch_sl === '是' ? '已触及' : r.touch_sl === '否' ? '未触及' : '—';
    const tgS = r.reach_tg === '是' ? '已到达' : r.reach_tg === '否' ? '未到达' : '—';

    /* 高开超限幅度 / 破位幅度 */
    let gapHtml = '';
    if (!bought && r.buyLimit > 0 && r.open > 0) {
      const gp = ((r.open / r.buyLimit - 1) * 100).toFixed(1);
      gapHtml = '<span class="m26-c-down" style="font-weight:700">+' + gp + '%</span> 超限';
    } else if (!bought && r.stopLoss > 0 && r.open > 0) {
      const gp = ((1 - r.open / r.stopLoss) * 100).toFixed(1);
      gapHtml = '<span class="m26-c-down" style="font-weight:700">-' + gp + '%</span> 破位';
    }

    /* 距离止损/目标的百分比 */
    const slDist = bought && r.stopLoss > 0 ? (((r.low / r.stopLoss - 1)) * 100).toFixed(1) : '';
    const tgDist = bought && r.target > 0 ? (((r.high / r.target - 1)) * 100).toFixed(1) : '';

    return '<div class="lg-card">'
      /* ---- 标题行：名称/代码 + 收盘价 + 涨幅 + 收益 ---- */
      + '<div class="lg-hd"><span class="lg-no">' + (i + 1) + '</span>'
      + '<b>' + (r.name || '—') + '</b><span class="lg-code">' + (r.code || '') + '</span>' + boardBadge(r.code)
      + '<span class="lg-day-chg ' + dc.cls + '">' + dc.v + '</span>'
      + '<span class="lg-ret ' + dirCls(r.ret) + '">' + retTxt + '</span></div>'

      /* ---- 状态条 ---- */
      + '<div class="lg-badge ' + badgeCls + '">' + badge + '</div>'

      /* ---- 行情五格：开盘/收盘/介入上限/止损/目标 ---- */
      + '<div class="lg-grid5">'
      + '<div class="lg-cell5"><span class="lg-k">开盘价</span><span class="lg-v">' + f2(r.open) + '</span></div>'
      + '<div class="lg-cell5"><span class="lg-k">收盘价</span><span class="lg-v">' + f2(r.close) + '</span></div>'
      + '<div class="lg-cell5"><span class="lg-k">介入上限</span><span class="lg-v m26-c-warn">' + f2(r.buyLimit) + '</span>'
        + (gapHtml ? '<span class="lg-s5">' + gapHtml + '</span>' : '<span class="lg-s5">' + (bought ? '已成交' : '高开放弃') + '</span>')
        + '</div>'
      + '<div class="lg-cell5"><span class="lg-k">止损价</span><span class="lg-v m26-c-down">' + f2(r.stopLoss) + '</span>'
        + (slDist ? '<span class="lg-s5 ' + (parseFloat(slDist) < 0 ? 'm26-c-up' : '') + '">' + (parseFloat(slDist) >= 0 ? '最低距止损 +' + slDist + '%' : '最低破止损 ' + slDist + '%') + '</span>' : '<span class="lg-s5">' + slS + '</span>')
        + '</div>'
      + '<div class="lg-cell5"><span class="lg-k">目标价</span><span class="lg-v m26-c-up">' + f2(r.target) + '</span>'
        + (tgDist ? '<span class="lg-s5 ' + (parseFloat(tgDist) >= 0 ? 'm26-c-up' : '') + '">' + (parseFloat(tgDist) >= 0 ? '最高距目标 -' + tgDist + '%' : '最高破目标 +' + (-parseFloat(tgDist)).toFixed(1) + '%') + '</span>' : '<span class="lg-s5">' + tgS + '</span>')
        + '</div>'
      + '</div>'

      /* ---- 持仓中：三档卖出对照尺（价位均来自台账真实值，不是编造的实际卖价） ---- */
      + (bought && !sold ? (function () {
        const buy = parseFloat(r.open), sl = parseFloat(r.stopLoss), tg = parseFloat(r.target), cur = parseFloat(r.close);
        if (![buy, sl, tg, cur].every(isFinite) || buy <= 0) return '';
        const cell = (k, px, v) => '<div class="lg-cell5"><span class="lg-k">' + k + '</span>'
          + '<span class="lg-v ' + dirCls(v) + '">' + f2(px) + '</span>'
          + '<span class="lg-s5 ' + dirCls(v) + '">' + pctS(v) + '</span></div>';
        return '<div class="lg-sellcmp">'
          + '<div class="lg-sellcmp-t">🧭 卖出对照尺（按买入 @' + f2(buy) + ' 算 · 价位为真实值，收益为情景预览）</div>'
          + '<div class="lg-grid5">'
          + cell('触止损卖', sl, sl / buy - 1)
          + cell('目标卖', tg, tg / buy - 1)
          + cell('按现价卖', cur, cur / buy - 1)
          + '</div>'
          + '<div class="lg-foot" style="margin-top:5px">实际卖出以 ' + fmtD(r.exit_date || '') + ' 开盘价为准（现按收盘预览）；'
          + '触止损/到目标为盘中触发价，非实际成交价。</div>'
          + '</div>';
      })() : '')

      /* ---- 买卖结果行 ---- */
      + '<div class="lg-foot">'
      + (bought ? '买入 <b>@' + f2(r.open) + '</b>　盘中 L:' + f2(r.low) + ' / H:' + f2(r.high) + '　'
        + (sold ? '卖出 <b>@' + (r.exit_price != null ? f2(r.exit_price) : '—') + '</b>' : '现价 <b>' + f2(r.close) + '</b>') + '　' + why
        : why)
      + '</div></div>';
  }

  /* 2560切换前观察台账卡（与选股战绩并列、不横比；2026-12-27 起 2560 恢复买点口径） */
  function watchStatsCard(w) {
    const head = '<div class="m26-card" style="margin-top:14px">'
      + '<div class="m26-sec-t">🔗 2560选股 · 切换前观察台账（并列展示，不与选股战绩横比）</div>'
      + '<div class="lg-foot" style="margin:2px 0 10px">⚠️ 下方为 2026-12-21~12-26 <b>切换前观察数据</b>（无开仓记录）；2026-12-27 起 2560 恢复买点口径（启动强度四条件+大盘三态控仓），与切换前数据及上方战绩<b>均不可横比</b>。</div>';
    if (!w || w.status === 'pending' || !w.history_days) {
      return head + '<div class="m26-empty">待累积：'
        + UI.esc((w && w.notes && w.notes[0]) || '观察台账从 2026-12-21 起按日记录，暂无历史。不回补、不编造。')
        + '</div></div>';
    }
    const cf = w.confirm || {}, st = w.streak || {}, nr = w.next_ret || {};
    let body = '<div class="m26-stats">'
      + '<span class="m26-stat">台账天数 <b>' + (w.history_days || 0) + '</b></span>'
      + '<span class="m26-stat">C→D确认 <b>' + pctP(cf.rate) + '</b>（n=' + (cf.n || 0) + '）</span>'
      + '<span class="m26-stat">连续在态 <b>' + f2(st.avg_days) + '</b> 天</span>'
      + '</div>';
    body += '<div class="m26-cell-sub" style="margin-top:8px">次交易日价格收益（非交易收益）：</div><div class="m26-stats">';
    ['D', 'C', 'B', 'A'].forEach(k => {
      const x = nr[k] || {};
      body += '<span class="m26-stat">' + k + ' <b class="' + dirCls(x.avg) + '">' + pctS(x.avg)
        + '</b> · 胜率 ' + pctP(x.win_rate) + '（n=' + (x.n || 0) + '）</span>';
    });
    body += '</div>';
    return head + body + '</div>';
  }

  /* 2560选股 · 逐笔实盘买卖台账卡（另一套系统，与上方战绩并列、不横比；2026-12-27 新口径起累积） */
  function m2560LedgerCard(m) {
    const head = '<div class="m26-card" style="margin-top:14px">'
      + '<div class="m26-sec-t">🎯 2560选股 · 逐笔买卖台账（另一套系统，并列展示，不与上方战绩横比）</div>'
      + '<div class="lg-foot" style="margin:2px 0 10px">方案A口径：买=T+1开盘价直接买 · 卖=持有至第5交易日收盘（对齐启动强度回测，不判盘中止损/目标）。'
      + '2026-12-27 恢复买点口径起累积，切换前 D 恒为 0、不回补历史逐笔。</div>'
      + '<details style="margin:2px 0 10px"><summary style="cursor:pointer;font-size:12px;color:var(--muted)">▸ 2560 买卖规则（方案A，点击展开）</summary>'
      + '<div class="lg-rules">'
      + '<div class="lg-rule"><b class="lg-rk">🎯 买入</b><span>D 买点（启动强度四条件：量比≥1.5、实体≥2%、当日涨幅≥2.5%、20日涨幅∈(0,25%]）收盘确认后，<b>T+1 按开盘价直接买入</b>；不设高开上限、不设破位回避，买点价=c0 仅展示参考。</span></div>'
      + '<div class="lg-rule"><b class="lg-rk">💰 卖出</b><span><b>持有至信号日后第 5 个交易日收盘卖</b>（HOLD_DAYS=5，对齐启动强度回测）；不判盘中止损/目标，收益 = 到期收盘 / 买入开盘 − 1。</span></div>'
      + '<div class="lg-rule"><b class="lg-rk">🛑 大盘控仓</b><span>复用个股大盘三态闸门：off 空仓(0只) / light 减量(≤3只) / ok 正常(≤5只)；好≤5、坏不开仓。</span></div>'
      + '<div class="lg-rule"><b class="lg-rk">🔍 只记不拦</b><span>止损/目标（MA25 或 2×ATR 夹逼）仅展示；高开超限/开盘破位/盘中触止损/触目标只记诊断标记、不触发买卖，供攒够样本后按方案B评估是否加止盈止损。</span></div>'
      + '<div class="lg-rule"><b class="lg-rk">🗓 空仓日</b><span>D=0 归类「空仓日·无票选出」，不计入买入样本与胜率；2026-12-27 起累积，切换前不回补。</span></div>'
      + '</div></details>';
    if (!m || !m.cum) {
      return head + '<div class="m26-empty">待累积：新口径首跑后自动生成逐笔台账，不编造。</div></div>';
    }
    const c = m.cum || {};
    const cat = m.category || {};
    /* 今日决策 + 归类整理（与个股「空仓也是操作」对齐，空仓日也归类记录） */
    let body = '<div style="background:var(--muted);border-left:3px solid var(--amber);border-radius:var(--border-radius-md);'
      + 'padding:9px 12px;font-size:13px;font-weight:500;">' + UI.esc(m.decision || '待累积：暂无决策记录。') + '</div>';
    body += '<div class="m26-cell-sub" style="margin-top:8px">归类整理：'
      + '信号日 <b>' + (cat.total_days || 0) + '</b> 天 · 空仓/无票 <b>' + (cat.empty_days || 0) + '</b> 天'
      + ' · 有票 <b>' + (cat.pick_days || 0) + '</b> 天'
      + ' · 持仓中 <b>' + (cat.holding_days || 0) + '</b> · 已了结 <b>' + (cat.done_days || 0) + '</b> 天</div>';
    body += '<div class="m26-stats" style="margin-top:10px">'
      + '<span class="m26-stat">已了结 <b>' + (c.n_total || 0) + '</b> 笔</span>'
      + '<span class="m26-stat">胜率 <b class="' + dirCls((c.win_rate || 0) - 0.5) + '">' + pctP(c.win_rate) + '</b></span>'
      + '<span class="m26-stat">均益 <b class="' + dirCls(c.avg_ret) + '">' + pctS(c.avg_ret) + '</b></span>'
      + '</div>';
    if (c.n_total) {
      body += '<div class="m26-cell-sub" style="margin-top:8px">观察诊断（不触发买卖，供后续评估是否加止盈止损）：'
        + '高开 ' + (c.diag_highopen_n || 0) + ' · 破位 ' + (c.diag_break_n || 0)
        + ' · 盘中触止损 ' + (c.diag_sl_n || 0) + ' · 触目标 ' + (c.diag_tg_n || 0) + ' 笔</div>';
    }
    /* 逐笔明细折叠：默认收起，手机端不占屏 */
    const hist = (m.history || []).filter(d => (d.rows || []).some(r => r.ret != null));
    if (hist.length) {
      let det = '<div class="m26-fold" style="margin-top:10px"><div class="m26-fold-h" onclick="this.parentElement.classList.toggle(\'m26-open\')">'
        + '▸ 逐笔明细（' + hist.length + ' 个信号日，点击展开）</div><div class="m26-fold-b">';
      hist.forEach(d => {
        det += '<div class="lg-foot" style="margin:6px 0 4px">信号日 ' + UI.esc(d.signal_date)
          + ' → 买 ' + UI.esc(d.buy_date) + ' · ' + (d.summary || {}).buy_n + '/' + (d.summary || {}).pick_n
          + ' 买入</div><div class="m26-cell-sub">';
        (d.rows || []).filter(r => r.ret != null).forEach(r => {
          det += UI.esc(r.name) + '(' + UI.esc(r.code) + ') 买@' + f2(r.open)
            + ' → 收盘@' + f2(r.exit_price)
            + ' <b class="' + dirCls(r.ret) + '">' + pctS(r.ret) + '</b><br>';
        });
        det += '</div>';
      });
      det += '</div></div>';
      body += det;
    }
    return head + body + '</div>';
  }

  function render() {
    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">实盘每日记录</h1>
          <p class="page-sub">验证盘后选股名单次日实际命中 · 长期准确率跟踪 · 交易台账</p>
        </div>
      </div>
      <div id="verifyRoot" class="verify-root">
        <div class="m26-card"><div class="m26-loading">加载中…</div></div>
      </div>`;
  }

  function mount(reg) {
    const root = document.getElementById('verifyRoot');
    if (!root) return;
    _today = (V && V.store && V.store.DT && V.store.DT.today) ? V.store.DT.today() : new Date().toISOString().slice(0, 10);
    load(root);
    /* 右上角刷新：立即重新拉线上台账（原先只重绘本地数据，看起来像没更新） */
    if (reg) reg.onReload = () => {
      const el = document.getElementById('verifyRoot');
      if (el) return load(el);
    };
    const t = setInterval(() => { if (document.body.contains(root)) load(root); else clearInterval(t); }, 60000);
  }

  let _today = '';

  async function load(root) {
    let html = '';
    /* 并行取 2560 观察台账 + 2560 逐笔买卖台账（失败不影响主台账展示） */
    const watchP = fetch('/api/reports/m2560_watch_stats.json' + TS(), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    const m26LedgerP = fetch('/api/reports/m2560_ledger.json' + TS(), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    try {
      const r = await fetch('/api/reports/verify_ledger.json' + TS(), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const LEDGER = await r.json();
      if (!LEDGER || !LEDGER.days) {
        html = '<div class="m26-card"><div class="m26-empty">暂无验证数据。每日 16:15 自动化跑批后自动生成。</div></div>';
        root.innerHTML = html; return;
      }
      _today = _today || (LEDGER.today || '');
      const cum = LEDGER.cum || {};
      const days = LEDGER.days || [];

      /* ① 累计战绩 */
      html += '<div class="m26-sec-t">📊 累计战绩（' + (cum.day_n || 0) + ' 个信号日）</div>';
      if (cum.n_total) {
        html += '<div class="m26-stats">'
          + '<span class="m26-stat">总样本 <b>' + cum.n_total + '</b></span>'
          + '<span class="m26-stat">胜率 <b class="' + dirCls(cum.win_rate - 0.5) + '">' + pctP(cum.win_rate) + '</b></span>'
          + '<span class="m26-stat">平均收益 <b class="' + dirCls(cum.avg_ret) + '">' + pctS(cum.avg_ret) + '</b></span>'
          + '<span class="m26-stat">止损率 <b class="m26-c-down">' + pctP(cum.sl_rate) + '</b></span>'
          + '<span class="m26-stat">达标率 <b class="m26-c-up">' + pctP(cum.tg_rate) + '</b></span>'
          + '</div>';
      }
      /* 分工指路（2026-09-08 去重）：买卖规则常驻「个股拆解选股」，月/季/年汇总在「周期总结」 */
      html += '<div class="lg-foot" style="margin:4px 0 10px">📍 本页管<b>复盘与战绩</b>：持仓明细 + 历史已了结。'
        + '买卖规则见 <b>「个股拆解选股」</b>；月/季/年汇总 → <b>「周期总结」</b>。</div>';

      /* ② 持仓中：昨天选出 → 今天买入（买卖规则不再重复展示，常驻于「个股拆解选股」页） */
      const holdDay = days.find(d => d.phase === 'holding');
      if (holdDay) {
        const s = holdDay.summary || {};
        html += '<div class="lg-block">'
          + '<div class="lg-block-t">🟢 昨天 ' + fmtD(holdDay.signal_date) + ' 选出 → ' + relDay(holdDay.buy_date) + ' ' + fmtD(holdDay.buy_date) + ' 开盘买入'
          + '<span class="lg-tag lg-tag-hold">持仓中</span></div>'
          + '<div class="lg-sub">实盘开仓 ' + s.buy_n + '/' + s.pick_n + ' 只'
          + (s.skip_n ? '（' + s.skip_n + ' 只按纪律未买入）' : '')
          + '　平均 <b class="' + dirCls(s.avg_ret) + '">' + pctS(s.avg_ret) + '</b>'
          + '　可卖出日 ' + fmtD(holdDay.sell_date) + '</div>';
        (holdDay.rows || []).forEach((r, i) => { html += card(r, i); });
        html += '<div class="lg-foot">⚠️ 未了结：收益为按最新收盘价计算的<b>预览值</b>，实际卖出价以 ' + fmtD(holdDay.sell_date) + ' 的止损/达标/收盘为准。</div></div>';
      }

      /* ④ 今天选出 → 下个交易日执行 */
      /* 验证页没有今日 D 列表（那是 pickscreen 页的事），这里跳过或提示 */

      /* ⑤ 历史已了结：全量 history 按信号月份分组折叠（2026-11-14 升级：空仓日/纪律放弃日也逐日展示，不跳日子） */
      const histAll = LEDGER.history || days;
      /* 去重：days 与 history 可能有重叠（按 signal_date+phase 去重，同日同相取第一条） */
      const seenKey = {};
      const allDays = histAll.filter(d => {
        const k = (d.signal_date || '') + '|' + (d.phase || '');
        if (seenKey[k]) return false;
        seenKey[k] = true; return true;
      }).sort((a, b) => (a.signal_date || '').localeCompare(b.signal_date || ''));
      const doneDays = allDays.filter(d => d.phase === 'done');
      /* 2026-12-15 修复：holding(持仓中)/listed(今日选出待验证) 不是空仓，
         旧版用 phase!=='done' 把它们误渲染成「未开仓·未产出名单」，与上方持仓卡自相矛盾。
         真正「未开仓/放弃」只有 empty(空仓日) 与 skipped(全跳过) 两类。 */
      const emptyDays = allDays.filter(d => d.phase === 'empty' || d.phase === 'skipped');
      if (allDays.length) {
        const groups = {};
        allDays.forEach(d => {
          const k = (d.signal_date || '').slice(0, 7);
          if (!groups[k]) groups[k] = [];
          groups[k].push(d);
        });
        const months = Object.keys(groups).sort().reverse();
        html += '<div class="m26-fold" id="vHist"><div class="m26-fold-h" onclick="this.parentElement.classList.toggle(\'m26-open\')">'
          + '📁 历史逐日记录（共 ' + allDays.length + ' 个交易日：已了结 ' + doneDays.length + ' 批 · 未开仓/放弃 ' + emptyDays.length + ' 日，不跳日子）<span class="m26-fold-arrow">▸</span></div>'
          + '<div class="m26-fold-b">';
        months.forEach(m => {
          const list = groups[m];
          const monthLabel = m.replace('-', '年') + '月';
          const doneList = list.filter(d => d.phase === 'done');
          const ms = doneList.reduce((acc, d) => {
            const s = d.summary || {};
            acc.pick_n += s.pick_n || 0;
            acc.buy_n += s.buy_n || 0;
            acc.sl_n += s.sl_n || 0;
            acc.tg_n += s.tg_n || 0;
            acc.win_n += s.win_n || 0;
            if (s.avg_ret) acc.avg_rets.push(s.avg_ret);
            return acc;
          }, { pick_n: 0, buy_n: 0, sl_n: 0, tg_n: 0, win_n: 0, avg_rets: [] });
          const mWinRate = ms.buy_n ? (ms.win_n / ms.buy_n) : 0;
          const mAvgRet = ms.avg_rets.length ? (ms.avg_rets.reduce((a, b) => a + b, 0) / ms.avg_rets.length) : 0;
          const mTotalRet = ms.avg_rets.length ? ms.avg_rets.reduce((a, b) => a + b, 0) : 0;
          html += '<div class="m26-fold">'
            + '<div class="m26-fold-h" onclick="this.parentElement.classList.toggle(\'m26-open\')">'
            + '📅 ' + monthLabel + '（' + doneList.length + ' 批已了结'
            + (list.length - doneList.length ? ' · ' + (list.length - doneList.length) + ' 日未开仓' : '') + '）'
            + '　选出 ' + ms.pick_n + ' / 买入 ' + ms.buy_n
            + '　胜率 <b class="' + dirCls(mWinRate - 0.5) + '">' + pctP(mWinRate) + '</b>'
            + '　平均 <b class="' + dirCls(mAvgRet) + '">' + pctS(mAvgRet) + '</b>'
            + '　累计 <b class="' + dirCls(mTotalRet) + '">' + pctS(mTotalRet) + '</b>'
            + '<span class="m26-fold-arrow">▸</span></div>'
            + '<div class="m26-fold-b">';
          /* 按日期倒序逐日展示（最新在上）：done 批次完整明细；empty/skipped 日也占一行写明原因，不跳日子 */
          list.slice().sort((a, b) => (b.signal_date || '').localeCompare(a.signal_date || '')).forEach(d => {
            const s = d.summary || {};
            if (d.phase !== 'done') {
              /* 按 phase 细分，避免把「持仓中/待验证」误标成空仓（2026-12-15 修复） */
              const ph = d.phase || '';
              let reason, tag, tagCls;
              if (ph === 'listed') {
                reason = '今日选出 ' + (s.pick_n || 0) + ' 只，'
                  + UI.esc(d.await_label || '待下个交易日开盘验证（开盘价 ≤ 介入上限才买入，高开即放弃）');
                tag = '待验证'; tagCls = 'lg-tag-hold';
              } else if (ph === 'holding') {
                reason = '已买入 ' + (s.buy_n || 0) + '/' + (s.pick_n || 0) + ' 只，持仓中'
                  + (s.skip_n ? '（' + s.skip_n + ' 只按纪律未买入）' : '')
                  + '　当前收益 <b class="' + dirCls(s.avg_ret) + '">' + pctS(s.avg_ret) + '</b>'
                  + '　可卖出日 ' + fmtD(d.sell_date);
                tag = '持仓中'; tagCls = 'lg-tag-hold';
              } else if (ph === 'skipped') {
                reason = '选出 ' + (s.pick_n || 0) + ' 只，但全部按纪律未买入（高开超限/开盘破位）';
                tag = '纪律放弃'; tagCls = 'lg-skip';
              } else {
                reason = UI.esc(d.empty_reason || '当日未产出选股名单（空仓）');
                tag = '未开仓'; tagCls = 'lg-tag-hold';
              }
              html += '<div class="lg-block">'
                + '<div class="lg-block-t">📅 ' + fmtD(d.signal_date)
                + '<span class="lg-tag ' + tagCls + '" style="margin-left:6px">' + tag + '</span></div>'
                + '<div class="lg-sub">' + reason + '</div>'
                + '</div>';
              return;
            }
            html += '<div class="lg-block">'
              + '<div class="lg-block-t">📅 ' + fmtD(d.signal_date) + ' 选出 → ' + fmtD(d.buy_date) + ' 买入'
              + '<span class="lg-tag lg-tag-done">已了结</span></div>'
              + '<div class="lg-sub">开仓 ' + s.buy_n + '/' + s.pick_n + '　止损 ' + s.sl_n + '　达标 ' + s.tg_n
              + '　盈利 ' + s.win_n + '　平均 <b class="' + dirCls(s.avg_ret) + '">' + pctS(s.avg_ret) + '</b></div>';
            (d.rows || []).forEach((r, i) => { html += card(r, i); });
            html += '</div>';
          });
          html += '</div></div>';
        });
        html += '</div></div>';
      }

    } catch (e) {
      html = '<div class="m26-card"><div class="m26-empty" style="color:var(--red,#e5534c)">加载失败：' + UI.esc(e.message) + '</div></div>';
    }
    /* 2560 两张卡：观察台账 + 逐笔买卖台账（无论主台账成败都追加，并列展示，不横比） */
    const watch = await watchP;
    const m26Ledger = await m26LedgerP;
    html += watchStatsCard(watch);
    html += m2560LedgerCard(m26Ledger);
    root.innerHTML = html || '<div class="m26-card"><div class="m26-empty">暂无数据</div></div>';
  }

  return { title: '实盘每日记录', desc: '每日实盘执行记录 · T+1 验证与交易台账', render, mount };
})();
