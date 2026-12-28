/* ============================================================
   views-summary.v1.js · 周期总结（SPA 内嵌栏目 + 独立页双模式）
   ------------------------------------------------------------
   - SPA 模式：注册 V.summary，由 app.js 渲染到主面板（正常栏目，无跳转）
   - 独立页模式：summary.html 直链时渲染到 #smRoot（缓存兜底入口）
   - 数据：fetch ./api/reports/period_summary.json（no-store 实时）
   注意：拼接 HTML 时所有 const/let 必须在 return / 使用之前声明（ASI 截断铁律）。
   ============================================================ */
(function () {
  'use strict';

  /* 板块标签（按代码前缀，中性提示，不改打分逻辑） */
  function boardInfo(code) {
    var c = (code || '').toString();
    if (/^(688|689)/.test(c)) return { label: '科创' };
    if (/^(8|4|920)/.test(c)) return { label: '北交' };
    if (/^(300|301)/.test(c)) return { label: '创业' };
    return { label: '主板' };
  }
  function boardBadge(code) {
    var b = boardInfo(code);
    return '<span class="ps-board" title="所属板块：' + b.label + '">' + b.label + '</span>';
  }

  var DATA = null;
  var LEARN = null;    /* 学习模式数据（learning_summary.json） */
  var WATCH = null;    /* 2560观察台账（m2560_watch_stats.json，非买点、不与选股战绩横比） */
  var LEDGER = null;   /* 2560逐笔买卖台账（m2560_ledger.json，方案A口径，与上方战绩并列不横比） */
  var TAB = 'month';   /* month | quarter | year | learn */

  /* ---------- 工具函数 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function pct(v, digits) {
    if (v == null || isNaN(v)) return '—';
    var d = (digits === undefined) ? 2 : digits;
    return (v >= 0 ? '+' : '') + (v * 100).toFixed(d) + '%';
  }
  function pctPlain(v, digits) {
    if (v == null || isNaN(v)) return '—';
    var d = (digits === undefined) ? 1 : digits;
    return (v * 100).toFixed(d) + '%';
  }
  function cls(v) {
    if (v == null || isNaN(v)) return 'sm-flat';
    return v > 0 ? 'sm-up' : (v < 0 ? 'sm-down' : 'sm-flat');
  }
  function fmtD(s) {
    if (!s) return '—';
    var p = String(s).split('-');
    return p.length >= 3 ? (p[1] + '/' + p[2]) : s;
  }
  function num(v) {
    return (v == null || isNaN(v)) ? 0 : v;
  }

  /* ---------- 内嵌样式（只注入一次，两种模式共用） ---------- */
  var CSS_INJECTED = false;
  function injectCss() {
    if (CSS_INJECTED) return;
    CSS_INJECTED = true;
    var st = document.createElement('style');
    st.textContent = [
      '.sm-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px;margin-bottom:14px}',
      '.sm-kpi{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-sm);padding:10px 12px}',
      '.sm-kpi .k{font-size:11px;color:var(--ink-3);margin-bottom:3px}',
      '.sm-kpi .v{font-size:17px;font-weight:750;color:var(--ink);line-height:1.2}',
      '.sm-kpi .v small{font-size:11px;font-weight:500;color:var(--ink-3);margin-left:2px}',
      '.sm-tbl{width:100%;border-collapse:collapse;font-size:12px}',
      '.sm-tbl th,.sm-tbl td{padding:7px 8px;text-align:center;border-bottom:1px solid var(--line);white-space:nowrap}',
      '.sm-tbl th{color:var(--ink-3);font-weight:600;font-size:11.5px;background:var(--panel-2)}',
      '.sm-tbl td.l,.sm-tbl th.l{text-align:left}',
      '.sm-tbl tbody tr:hover{background:var(--panel-2)}',
      '.sm-up{color:#e5484d;font-weight:700}.sm-down{color:#12a150;font-weight:700}.sm-flat{color:var(--ink-3)}',
      '.sm-badge{display:inline-block;font-size:10.5px;padding:1px 7px;border-radius:999px;margin-left:6px;vertical-align:1px}',
      '.sm-badge.done{background:rgba(18,161,80,.13);color:#12a150}',
      '.sm-badge.hold{background:rgba(255,159,10,.15);color:#c47b00}',
      '.sm-badge.skip{background:rgba(140,140,150,.16);color:#6b6b76}',
      '.sm-badge.empty{background:rgba(56,110,216,.14);color:#2f6bd8}',
      '.sm-badge.listed{background:rgba(139,92,246,.15);color:#7c4dff}',
      '.sm-month{margin-top:10px}',
      '.sm-batch{border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--panel);padding:9px 11px;margin-top:8px}',
      '.sm-batch-t{font-size:12.5px;font-weight:700;color:var(--ink);display:flex;align-items:center;gap:7px;flex-wrap:wrap}',
      '.sm-batch-s{font-size:11px;color:var(--ink-3);margin:3px 0 7px;line-height:1.6}',
      '.sm-empty{padding:28px 12px;text-align:center;color:var(--ink-3);font-size:13px}',
      '.sm-tip{font-size:11.5px;color:var(--ink-3);padding:8px 12px;background:var(--panel-2);border:1px dashed var(--line);border-radius:var(--radius-sm);margin-top:12px;line-height:1.7}',
      '.sm-verdict{border-left:4px solid #7c4dff;border-radius:8px;padding:11px 14px;margin-bottom:14px;font-size:12.5px;line-height:1.7;background:var(--panel)}',
      '.sm-verdict b{color:var(--ink)}',
      '.sm-brief{border:1px solid var(--line);border-left:4px solid #2f6bd8;border-radius:var(--radius-sm);background:var(--panel);padding:10px 12px;margin-bottom:10px;font-size:12.5px;line-height:1.75}',
      '.sm-brief-h{font-weight:750;color:var(--ink);margin-bottom:4px;font-size:13px}',
      '.sm-brief-b{color:var(--ink-2)}',
      '.sm-brief-li{margin-top:2px}',
      '.sm-brief-sugg{margin-top:6px;padding:7px 10px;background:var(--panel-2);border-radius:8px;font-size:12px;color:var(--ink)}',
      '.sm-sync{border:1px solid var(--line);border-left:4px solid #e5484d;border-radius:var(--radius-sm);background:var(--panel);padding:10px 12px;margin:12px 0;font-size:12.5px;line-height:1.8;color:var(--ink-2)}',
      '.sm-sync b{color:var(--ink)}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------- 汇总表格 ---------- */
  /* ---------- 周期总结报告 + 下一步建议（按台账自动生成，随 build_summary 每日更新） ---------- */
  function gradeOf(r) {
    var v = r.total_ret;
    if (v == null) return { t: '—', c: '' };
    if (v > 0.01) return { t: '盈利', c: 'good' };
    if (v >= -0.01) return { t: '打平', c: '' };
    return (r.sl_rate != null && r.sl_rate >= 0.6) ? { t: '弱市受损', c: 'bad' } : { t: '亏损', c: 'bad' };
  }

  function briefHtml(r, prev) {
    var g = gradeOf(r);
    var bal = 0.431; /* 盈亏平衡胜率（75 笔、费 0.102%/笔 实测） */
    var lines = [];
    var buy = num(r.buy_n);
    /* 月级真实派生指标（分母=当月实际买入笔数，缺失不编造） */
    var slRate = (buy > 0 && r.sl_n != null) ? r.sl_n / buy : null;
    var tgRate = (buy > 0 && r.tg_n != null) ? r.tg_n / buy : null;
    /* 一句话结论 */
    var head = '<b>' + esc(r.label) + '：</b>买入 ' + num(r.buy_n) + ' 笔，胜率 '
      + pctPlain(r.win_rate) + '，每笔均 <b class="' + cls(r.avg_ret) + '">' + pct(r.avg_ret) + '</b>'
      + '，累计 <b class="' + cls(r.total_ret) + '">' + pct(r.total_ret) + '</b>'
      + '（评级：<b class="' + (g.c === 'good' ? 'up' : g.c === 'bad' ? 'down' : '') + '">' + g.t + '</b>）。';
    /* 环比 */
    if (prev && prev.total_ret != null && r.total_ret != null) {
      var d = (r.total_ret - prev.total_ret) * 100;
      lines.push((d >= 0 ? '📈 较上期（' + esc(prev.label) + '）改善 +' : '📉 较上期（' + esc(prev.label) + '）恶化 ')
        + d.toFixed(2) + ' 个百分点。');
    }
    /* ===== 按月定制诊断 + 建议：每条都锚定当月真实指标 + 已验证结论 ===== */
    var sugg = [];
    var diag = [];

    /* ① 样本量：小样本月的结论要打折扣，先明说（12月仅6笔） */
    if (buy > 0 && buy < 10) {
      diag.push('⚠️ 本月仅 ' + buy + ' 笔，样本偏小，单月胜率/收益波动大，不宜据此改引擎。');
    }

    /* ② 止损率——锚定"弱市是放大器"结论（10月 78.6% 已验证） */
    if (slRate != null && slRate >= 0.6) {
      diag.push('🔻 止损先触发 ' + num(r.sl_n) + '/' + buy + ' = ' + pctPlain(slRate) + '，止损密集。');
      if (slRate >= 0.75) {
        sugg.push('止损率 ' + pctPlain(slRate) + ' 已与已验证的 10 月弱市高位 78.6% 相当——按「弱市回避」结论：闸门分 < 0 的偏冷日直接降仓/空仓，别在弱市里硬做。');
      } else {
        sugg.push('止损率 ' + pctPlain(slRate) + ' 偏高（≥60%）——对照「弱市放大器」结论，先查当月是否多为偏冷日；偏冷日按闸门分回避。');
      }
    }

    /* ③ 达标率——锚定卖法结论（T+2 开盘无条件卖） */
    if (tgRate != null && tgRate <= 0.1 && buy >= 8) {
      diag.push('🔻 达标仅 ' + num(r.tg_n) + '/' + buy + ' = ' + pctPlain(tgRate) + '，目标价极少够到。');
      sugg.push('达标率偏低——目标价设得过高可能是一因；可对照「优化看板」卖法结论：T+2 开盘无条件卖（回测 53.3%/-0.21%），叠加入场优化后 +26.2%，别死等目标价。');
    }

    /* ④ 胜率 vs 平衡线 + 入场缺口结论（小幅低开 -30.07% vs 其余 +4.54%） */
    if (r.win_rate != null && r.win_rate < bal) {
      diag.push('🔻 胜率低于盈亏平衡线 43.1%（扣费后），该节奏长期为负。');
      sugg.push('胜率 ' + pctPlain(r.win_rate) + ' 未过平衡线——优先执行「入场缺口」结论：9:25 开盘价落在小幅低开(-1%~0%)档直接不买（该档 32 笔 -30.07%，其余 43 笔 +4.54%）。');
      if (r.win_rate >= 0.40 && buy >= 20) {
        sugg.push('本月胜率 ' + pctPlain(r.win_rate) + '、' + buy + ' 笔样本较足，距平衡线仅 ' + ((bal - r.win_rate) * 100).toFixed(1) + ' 个百分点——只差临门一脚：先剔除低开档这一条，别急着动选股引擎。');
      }
    } else if (r.win_rate != null && r.win_rate >= bal && buy >= 8) {
      sugg.push('胜率 ' + pctPlain(r.win_rate) + ' 已过平衡线——当前节奏有效，保持 9:25 高开放弃纪律，继续双口径记账攒样本外证据。');
    }

    /* ⑤ 每笔均——区分"普遍小亏"与"个别拖累" */
    if (r.avg_ret != null && r.avg_ret < -0.02) {
      diag.push('🔻 每笔均 ' + pct(r.avg_ret) + '，单笔亏损偏大。');
      sugg.push('单笔均亏 ' + pct(r.avg_ret) + '——控制单票仓位、严格执行止损线（max(支撑×0.99, 收盘×0.93)），不让单笔拖累整月。');
    }

    /* ⑥ 盈利月的正向建议 */
    if (g.c === 'good') {
      sugg.unshift('✅ 本月累计 ' + pct(r.total_ret) + ' 为正——这是当前规则下的有效样本，复盘当月的入场条件（是否避开弱市/低开档）作为可复制模板，不要改引擎。');
    }

    /* ⑦ 兜底：若本月没命中任何具体问题，给中性建议 */
    if (!sugg.length) {
      sugg.push('本月各项指标未触及明显风险线——维持现有纪律，继续按双口径记账积累样本。');
    }
    lines = lines.concat(diag);
    var h = ['<div class="sm-brief">'];
    h.push('<div class="sm-brief-h">📋 ' + esc(r.label) + ' 总结报告</div>');
    h.push('<div class="sm-brief-b">' + head);
    for (var i = 0; i < lines.length; i++) h.push('<div class="sm-brief-li">' + lines[i] + '</div>');
    if (sugg.length) {
      h.push('<div class="sm-brief-sugg"><b>下一步建议</b>');
      for (var j = 0; j < sugg.length; j++) h.push('<div class="sm-brief-li">• ' + sugg[j] + '</div>');
      h.push('</div>');
    }
    h.push('</div></div>');
    return h.join('');
  }

  function periodTable(list) {
    if (!list || !list.length) {
      return '<div class="sm-empty">暂无数据</div>';
    }
    var h = [];
    /* 每期先出总结报告卡（最新期在最上），再出汇总表 */
    for (var b = 0; b < list.length; b++) {
      h.push(briefHtml(list[b] || {}, (b + 1) < list.length ? list[b + 1] : null));
    }
    h.push('<div style="overflow-x:auto"><table class="sm-tbl">');
    h.push('<thead><tr>'
      + '<th class="l">周期</th>'
      + '<th>批次</th>'
      + '<th>选出</th>'
      + '<th>买入</th>'
      + '<th>止损</th>'
      + '<th>达标</th>'
      + '<th>盈利</th>'
      + '<th>胜率</th>'
      + '<th>止损率</th>'
      + '<th>达标率</th>'
      + '<th>平均收益</th>'
      + '<th>累计收益</th>'
      + '<th class="l">区间</th>'
      + '</tr></thead><tbody>');
    for (var i = 0; i < list.length; i++) {
      var r = list[i] || {};
      h.push('<tr>'
        + '<td class="l"><b>' + esc(r.label) + '</b></td>'
        + '<td>' + num(r.count) + '</td>'
        + '<td>' + num(r.pick_n) + '</td>'
        + '<td>' + num(r.buy_n) + '</td>'
        + '<td>' + num(r.sl_n) + '</td>'
        + '<td>' + num(r.tg_n) + '</td>'
        + '<td>' + num(r.win_n) + '</td>'
        + '<td class="' + cls(r.win_rate == null ? null : (r.win_rate - 0.5)) + '">' + pctPlain(r.win_rate) + '</td>'
        + '<td>' + pctPlain(r.sl_rate) + '</td>'
        + '<td>' + pctPlain(r.tg_rate) + '</td>'
        + '<td class="' + cls(r.avg_ret) + '">' + pct(r.avg_ret) + '</td>'
        + '<td class="' + cls(r.total_ret) + '"><b>' + pct(r.total_ret) + '</b></td>'
        + '<td class="l">' + fmtD(r.min_date) + ' ~ ' + fmtD(r.max_date) + '</td>'
        + '</tr>');
    }
    h.push('</tbody></table></div>');
    return h.join('');
  }

  /* ---------- 单批次明细 ---------- */
  function batchHtml(b) {
    var s = b.summary || {};
    var h = [];
    var phase = b.phase || (b.settled ? 'done' : 'holding');
    var badgeCls = 'hold', badgeTxt = '持仓中';
    if (phase === 'done') { badgeCls = 'done'; badgeTxt = '已了结'; }
    else if (phase === 'skipped') { badgeCls = 'skip'; badgeTxt = '未触发/跳过'; }
    else if (phase === 'empty') { badgeCls = 'empty'; badgeTxt = '空仓'; }
    else if (phase === 'listed') { badgeCls = 'listed'; badgeTxt = '名单已出·待验证'; }
    h.push('<div class="sm-batch">');
    if (phase === 'empty') {
      h.push('<div class="sm-batch-t">📅 ' + fmtD(b.signal_date) + ' 盘后选股'
        + '<span class="sm-badge ' + badgeCls + '">' + badgeTxt + '</span></div>');
      h.push('<div class="sm-batch-s">' + esc(b.empty_reason || '当日未产出选股名单（空仓 / 0 只入选）') + '</div>');
    } else if (phase === 'listed') {
      h.push('<div class="sm-batch-t">📅 ' + fmtD(b.signal_date) + ' 盘后选股'
        + '<span class="sm-badge ' + badgeCls + '">' + badgeTxt + '</span></div>');
      h.push('<div class="sm-batch-s">'
        + '入选 <b>' + num(s.pick_n) + '</b> 只　'
        + esc(b.await_label || '等待下一交易日开盘验证（开盘价 ≤ 介入上限才买入，高开即放弃）')
        + '<br>开盘/收盘与收益待 T+1 验证跑批后自动填充'
        + '</div>');
    } else {
      h.push('<div class="sm-batch-t">📅 ' + fmtD(b.signal_date) + ' 选出 → ' + fmtD(b.buy_date) + ' 买入'
        + '<span class="sm-badge ' + badgeCls + '">' + badgeTxt + '</span></div>');
      h.push('<div class="sm-batch-s">'
        + '选出 ' + num(s.pick_n) + '　开仓 ' + num(s.buy_n) + '　放弃 ' + num(s.skip_n)
        + '　止损 ' + num(s.sl_n) + '　达标 ' + num(s.tg_n) + '　盈利 ' + num(s.win_n)
        + '　胜率 <b>' + pctPlain(s.win_rate) + '</b>'
        + '　平均 <b class="' + cls(s.avg_ret) + '">' + pct(s.avg_ret) + '</b>'
        + '</div>');
    }

    var rows = b.rows || [];
    if (rows.length) {
      h.push('<div style="overflow-x:auto"><table class="sm-tbl">');
      h.push('<thead><tr><th class="l">标的</th><th>评分</th><th>介入上限</th><th>止损</th>'
        + '<th>目标</th><th>开盘</th><th>收盘</th><th class="l">判定</th><th>收益</th></tr></thead><tbody>');
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i] || {};
        var judge = esc(r.hit_buy || r.exit_reason || r.note || '');
        h.push('<tr>'
          + '<td class="l"><b>' + esc(r.name) + '</b> <span style="color:var(--ink-3)">' + esc(r.code) + '</span>' + boardBadge(r.code) + '</td>'
          + '<td>' + (r.score == null ? '—' : Number(r.score).toFixed(0)) + '</td>'
          + '<td>' + (r.buyLimit == null ? '—' : Number(r.buyLimit).toFixed(2)) + '</td>'
          + '<td>' + (r.stopLoss == null ? '—' : Number(r.stopLoss).toFixed(2)) + '</td>'
          + '<td>' + (r.target == null ? '—' : Number(r.target).toFixed(2)) + '</td>'
          + '<td>' + (r._disp_open == null ? '—' : Number(r._disp_open).toFixed(2)) + '</td>'
          + '<td>' + (r._disp_close == null ? '—' : Number(r._disp_close).toFixed(2)) + '</td>'
          + '<td class="l">' + judge + '</td>'
          + '<td class="' + cls(r.ret) + '">' + pct(r.ret) + '</td>'
          + '</tr>');
      }
      h.push('</tbody></table></div>');
    }
    h.push('</div>');
    return h.join('');
  }

  /* ---------- 月度归档 ---------- */
  function monthsHtml(months) {
    if (!months || !months.length) return '<div class="sm-empty">暂无历史批次</div>';
    var h = [];
    for (var i = 0; i < months.length; i++) {
      var m = months[i] || {};
      var open = (i === 0) ? ' m26-open' : '';
      h.push('<div class="m26-fold sm-month' + open + '">');
      h.push('<div class="m26-fold-h" onclick="this.parentElement.classList.toggle(\'m26-open\')">'
        + '🗂 ' + esc(m.label) + '　' + m.batch_n + ' 批（了结 ' + m.done_n + '）'
        + '　买入 ' + m.buy_n + '　胜率 <b>' + pctPlain(m.win_rate) + '</b>'
        + '　平均 <b class="' + cls(m.avg_ret) + '">' + pct(m.avg_ret) + '</b>'
        + '<span class="m26-fold-arrow">▸</span></div>');
      h.push('<div class="m26-fold-b">');
      var bs = m.batches || [];
      for (var j = 0; j < bs.length; j++) {
        h.push(batchHtml(bs[j]));
      }
      h.push('</div></div>');
    }
    return h.join('');
  }

  /* ============================================================
     学习模式（只读观测）· 在「周期总结」页内新增「学习」标签
     数据：fetch ./api/reports/learning_summary.json
     ============================================================ */
  var CORR_KEYS = ['score', 'alpha20', 'volRatio', 'flow', 'rr', 'atrPct'];
  var CORR_LABELS = {
    'score': '综合得分', 'alpha20': '20日超额α', 'volRatio': '量比',
    'flow': '主力净流入%', 'rr': '盈亏比', 'atrPct': 'ATR振幅%'
  };

  function bandsTable(title, bands) {
    var h = ['<div style="margin-bottom:12px">'
      + '<div style="font-size:12px;font-weight:700;color:var(--ink);margin-bottom:5px">' + esc(title) + '</div>'];
    h.push('<table class="sm-tbl"><thead><tr><th class="l">档位</th><th>样本</th><th>胜率</th><th>平均收益</th></tr></thead><tbody>');
    var any = false;
    var arr = bands || [];
    for (var i = 0; i < arr.length; i++) {
      var b = arr[i] || {};
      if (num(b.n) === 0) continue;
      any = true;
      h.push('<tr><td class="l">' + esc(b.label) + '</td><td>' + num(b.n) + '</td>'
        + '<td class="' + cls(b.win == null ? null : b.win - 0.5) + '">' + pctPlain(b.win) + '</td>'
        + '<td class="' + cls(b.avg) + '">' + pct(b.avg) + '</td></tr>');
    }
    if (!any) h.push('<tr><td colspan="4" class="sm-flat">该因子样本无方差，无法区分胜负</td></tr>');
    h.push('</tbody></table></div>');
    return h.join('');
  }

  function corrTable(corr) {
    var h = ['<div class="card"><div class="card-head"><h3>🔗 因子 ↔ 收益 相关系数 (Pearson r)</h3>'
      + '<span class="sub">样本有限，仅供方向参考，勿单凭此改参数</span></div><div class="card-body">'];
    h.push('<table class="sm-tbl"><thead><tr><th class="l">因子</th><th>r</th><th>解读</th></tr></thead><tbody>');
    for (var i = 0; i < CORR_KEYS.length; i++) {
      var k = CORR_KEYS[i];
      var v = (corr || {})[k];
      var interp;
      if (v == null) interp = '样本不足';
      else if (Math.abs(v) >= 0.5) interp = '中强相关(' + (v > 0 ? '正' : '负') + ')';
      else if (Math.abs(v) >= 0.3) interp = '弱相关(' + (v > 0 ? '正' : '负') + ')';
      else interp = '基本无关';
      h.push('<tr><td class="l">' + esc(CORR_LABELS[k] || k) + '</td><td>' + (v == null ? '—' : v.toFixed(2)) + '</td><td>' + esc(interp) + '</td></tr>');
    }
    h.push('</tbody></table></div></div>');
    return h.join('');
  }

  function healthTable(L) {
    var hi = L.hi_rr_wr, lo = L.lo_rr_wr;
    var rrPredict = (hi != null && lo != null && hi > lo + 0.1) ? 'rr 有预测力' : 'rr 区分度弱';
    var sl = L.sl_rate, tg = L.tg_rate;
    var rows = [
      ['止损先触发率', pctPlain(sl), sl > 0.4 ? '偏高 → 止损偏紧或买点偏高' : '可接受'],
      ['目标达成率', pctPlain(tg), tg < 0.3 ? '偏低 → 目标设得偏乐观' : '合理'],
      ['高盈亏比(rr≥5)胜率', hi == null ? '—' : pctPlain(hi), rrPredict],
      ['低盈亏比(rr<5)胜率', lo == null ? '—' : pctPlain(lo), '—']
    ];
    var h = ['<div class="card"><div class="card-head"><h3>🩺 买卖点规则体检</h3>'
      + '<span class="sub">止损 / 目标设得合不合理</span></div><div class="card-body">'];
    h.push('<table class="sm-tbl"><thead><tr><th class="l">指标</th><th>数值</th><th>解读</th></tr></thead><tbody>');
    for (var i = 0; i < rows.length; i++) {
      h.push('<tr><td class="l">' + esc(rows[i][0]) + '</td><td>' + rows[i][1] + '</td><td class="l">' + esc(rows[i][2]) + '</td></tr>');
    }
    h.push('</tbody></table></div></div>');
    return h.join('');
  }

  function regimeTable(regime) {
    var h = ['<div class="card"><div class="card-head"><h3>🌦 不同市场趋势胜率</h3>'
      + '<span class="sub">沪深300 20日趋势分档</span></div><div class="card-body">'];
    h.push('<table class="sm-tbl"><thead><tr><th class="l">趋势档</th><th>样本</th><th>胜率</th><th>平均收益</th></tr></thead><tbody>');
    var arr = regime || [];
    var any = false;
    for (var i = 0; i < arr.length; i++) {
      var r = arr[i] || {};
      if (num(r.n) === 0) continue;
      any = true;
      h.push('<tr><td class="l">' + esc(r.label) + '</td><td>' + num(r.n) + '</td>'
        + '<td class="' + cls(r.win == null ? null : r.win - 0.5) + '">' + pctPlain(r.win) + '</td>'
        + '<td class="' + cls(r.avg) + '">' + pct(r.avg) + '</td></tr>');
    }
    if (!any) h.push('<tr><td colspan="4" class="sm-flat">暂无分档样本</td></tr>');
    h.push('</tbody></table></div></div>');
    return h.join('');
  }

  function learningKpis(L) {
    var items = [
      ['实战样本', num(L.n) + '<small>笔</small>'],
      ['总体胜率', '<span class="' + cls(L.win_rate == null ? null : L.win_rate - 0.5) + '">' + pctPlain(L.win_rate) + '</span>'],
      ['平均收益', '<span class="' + cls(L.avg_ret) + '">' + pct(L.avg_ret) + '</span>'],
      ['止损先触发率', pctPlain(L.sl_rate)],
      ['目标达成率', pctPlain(L.tg_rate)]
    ];
    var h = ['<div class="sm-kpis">'];
    for (var i = 0; i < items.length; i++) {
      h.push('<div class="sm-kpi"><div class="k">' + esc(items[i][0]) + '</div><div class="v">' + items[i][1] + '</div></div>');
    }
    h.push('</div>');
    return h.join('');
  }

  function learningHtml(L) {
    if (!L) {
      return '<div class="sm-empty">暂无学习数据（请先运行 learning_mode.py 生成 learning_summary.json）</div>';
    }
    var h = [];
    h.push('<div class="sm-verdict"><b>学习模式（只读观测 · 未改选股打分）</b><br>'
      + '基于 <b>' + num(L.n) + '</b> 笔已结算实战（剔除 ' + num(L.excluded) + ' 笔字段异常），'
      + '总体胜率 <b>' + pctPlain(L.win_rate) + '</b>，平均收益 <b>' + pct(L.avg_ret) + '</b>。'
      + '下方把「选股时的因子」与「实战结果」对照，告诉你哪类因子挑出的票更可能赚钱、'
      + '止损 / 目标设得合不合理、不同市况下该不该出手。<b>所有结论均为观测，未改动 daily_pick.py。</b>'
      + '<br><span style="color:var(--ink-3)">生成日期：' + esc(L.generated || '—') + ' · 每个交易日盘后学习跑批自动重算</span></div>');
    /* 与优化看板同源的已验证结论（回测截至 2026-11-13 台账 75 笔；样本外验证进行中） */
    h.push('<div class="sm-sync"><b>⚡ 已验证结论（与「优化看板」同源 · 回测截至 2026-11-13 台账 ' + num(L.n || 75) + ' 笔）</b>'
      + '<div>① <b>入场缺口是最大亏损源</b>：小幅低开(-1%~0%) 32 笔累计 <b class="sm-down">-30.07%</b>，其余 43 笔 <b class="sm-up">+4.54%</b> —— 9:25 开盘价落在这一档直接不买。</div>'
      + '<div>② <b>弱市是放大器</b>：10 月止损率先触发 78.6%，为最差月份 —— 大盘偏冷日（闸门分 < 0）降仓或空仓。</div>'
      + '<div>③ <b>卖法</b>：T+2 开盘无条件卖（回测 53.3%/-0.21%），叠加①②后回测 <b class="sm-up">+26.2%</b>；正用双口径记账攒样本外证据，验证通过前不改引擎。</div>'
      + '<div>④ <b>评分已饱和</b>：入选票得分几乎全是满分，总分无区分度——看下面分档表时请只看「量比 / 净流入 / rr」。</div>'
      + '<div style="margin-top:4px;color:var(--ink-3)">↑ 以上为本轮回测结论（不变）；上方 KPI 与分档表随每个交易日学习跑批自动更新。</div></div>');
    h.push(learningKpis(L));
    h.push('<div class="card" style="margin-top:12px"><div class="card-head"><h3>📊 因子分档胜率</h3>'
      + '<span class="sub">同档内样本胜率 · 量比 / 净流入最有区分度</span></div><div class="card-body">'
      + bandsTable('量比', L.vol_bands)
      + bandsTable('主力净流入', L.flow_bands)
      + bandsTable('综合得分', L.score_bands)
      + bandsTable('20日超额α', L.alpha_bands)
      + '</div></div>');
    h.push(corrTable(L.corr));
    h.push(healthTable(L));
    h.push(regimeTable(L.regime));
    h.push('<div class="sm-tip"><b>读表须知</b><br>'
      + '「综合得分」「α20」在入选后已<b>饱和</b>：样本里所有票得分都在 95–100、α20 都在 0–5（由入选门槛决定），'
      + '因此这两项<b>无法区分胜负</b>。真正有区分度的是<b>量比、主力净流入、盈亏比(rr)</b>。'
      + '想提升选股精度，应优化<b>分项因子</b>，而非调总分权重。</div>');
    return h.join('');
  }

  function fetchLearn() {
    if (LEARN) return Promise.resolve(LEARN);
    return fetch('./api/reports/learning_summary.json?_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { LEARN = d; return LEARN; })
      .catch(function () { LEARN = null; return null; });
  }

  function renderLearn(body) {
    if (LEARN) { body.innerHTML = learningHtml(LEARN); return; }
    body.innerHTML = '<div class="sm-empty">学习数据加载中…</div>';
    fetchLearn().then(function () {
      if (TAB === 'learn' && body) body.innerHTML = learningHtml(LEARN);
    });
  }

  /* ---------- KPI ---------- */
  function kpiHtml(cum) {
    var c = cum || {};
    var items = [
      ['累计样本', num(c.n_total) + '<small>只</small>'],
      ['总胜率', '<span class="' + cls(c.win_rate == null ? null : c.win_rate - 0.5) + '">' + pctPlain(c.win_rate) + '</span>'],
      ['平均收益', '<span class="' + cls(c.avg_ret) + '">' + pct(c.avg_ret) + '</span>'],
      ['止损率', pctPlain(c.sl_rate)],
      ['达标率', pctPlain(c.tg_rate)],
      ['覆盖批次', num(c.day_n) + '<small>批</small>']
    ];
    var h = ['<div class="sm-kpis">'];
    for (var i = 0; i < items.length; i++) {
      h.push('<div class="sm-kpi"><div class="k">' + esc(items[i][0]) + '</div>'
        + '<div class="v">' + items[i][1] + '</div></div>');
    }
    h.push('</div>');
    return h.join('');
  }

  /* ---------- 标签栏 ---------- */
  function tabBar() {
    var tabs = [['month', '月度'], ['quarter', '季度'], ['year', '年度'], ['learn', '学习']];
    var h = ['<div class="tab-bar" data-smtabs>'];
    for (var i = 0; i < tabs.length; i++) {
      var active = (tabs[i][0] === TAB) ? ' active' : '';
      h.push('<button class="tab-item' + active + '" data-p="' + tabs[i][0] + '">' + tabs[i][1] + '</button>');
    }
    h.push('</div>');
    return h.join('');
  }

  /* ---------- 2560切换前观察台账卡（并列展示、不与选股战绩横比；2026-12-27 恢复买点口径） ---------- */
  function watchHtml(w) {
    var h = ['<div class="card" style="margin-top:12px"><div class="card-head"><h3>🔗 2560选股 · 切换前观察台账（并列展示，不与选股战绩横比）</h3>'
      + '<span class="sub">切换前观察数据 · 无开仓记录 · 2026-12-27 起恢复买点口径</span></div><div class="card-body">'];
    h.push('<div class="sm-tip" style="margin-top:0">上方战绩为<b>选股系统</b>实盘执行结果；下方为 2560 <b>切换前观察数据</b>（12-21~12-26）。'
      + '2026-12-27 起 2560 恢复买点口径（启动强度四条件+大盘三态控仓），两套系统逻辑与口径不同，<b>胜率不可横比</b>，此处只做并列展示。</div>');
    if (!w || w.status === 'pending' || !w.history_days) {
      h.push('<div class="sm-empty">待累积：'
        + esc((w && w.notes && w.notes[0]) || '观察台账从 2026-12-21 起按日记录，暂无历史。不回补、不编造。')
        + '</div>');
      h.push('</div></div>');
      return h.join('');
    }
    var cf = w.confirm || {}, st = w.streak || {}, nr = w.next_ret || {};
    h.push('<div class="sm-kpis">'
      + '<div class="sm-kpi"><div class="k">台账天数</div><div class="v">' + num(w.history_days) + '</div></div>'
      + '<div class="sm-kpi"><div class="k">C→D确认率</div><div class="v"><span class="' + cls(cf.rate) + '">' + pct(cf.rate) + '</span></div></div>'
      + '<div class="sm-kpi"><div class="k">连续在态</div><div class="v">' + (st.avg_days == null ? '—' : Number(st.avg_days).toFixed(1) + '<small>天</small>') + '</div></div>'
      + '</div>');
    h.push('<table class="sm-tbl"><thead><tr><th class="l">层级</th><th>样本</th><th>次交易日均收益</th><th>胜率</th></tr></thead><tbody>');
    ['D', 'C', 'B', 'A'].forEach(function (k) {
      var x = nr[k] || {};
      h.push('<tr><td class="l">' + k + '</td><td>' + num(x.n) + '</td>'
        + '<td class="' + cls(x.avg) + '">' + pct(x.avg) + '</td>'
        + '<td class="' + cls(x.win_rate) + '">' + pct(x.win_rate) + '</td></tr>');
    });
    h.push('</tbody></table>');
    h.push('<div class="sm-tip">次交易日收益为<b>价格收益</b>（信号日收盘→T+2 收盘），非交易成交收益；样本 n&lt;' + num(w.min_n || 30) + ' 的层级不据此下结论。</div>');
    h.push('</div></div>');
    return h.join('');
  }

  /* ---------- 2560逐笔买卖台账卡（方案A口径，与上方战绩并列、不横比） ---------- */
  function ledgerHtml(m) {
    var h = ['<div class="card" style="margin-top:12px"><div class="card-head">'
      + '<h3>🎯 2560选股 · 逐笔买卖台账（方案A · 与上方战绩并列，不横比）</h3>'
      + '<span class="sub">买=T+1开盘价直接买 · 卖=持有至第5交易日收盘</span></div><div class="card-body">'];
    h.push('<div class="sm-tip" style="margin-top:0">方案A口径：对齐启动强度回测（不判盘中止损/目标，仅展示诊断）。'
      + '2026-12-27 恢复买点口径起累积，切换前 D 恒为 0、不回补历史逐笔；与上方选股战绩逻辑与口径不同，<b>胜率不可横比</b>。</div>');
    h.push('<details style="margin:2px 0 10px"><summary style="cursor:pointer;font-size:13px;color:var(--ink-3)">'
      + '▸ 2560 买卖规则（方案A，点击展开）</summary><div class="lg-rules">'
      + '<div class="lg-rule"><b class="lg-rk">🎯 买入</b><span>D 买点（启动强度四条件：量比≥1.5、实体≥2%、当日涨幅≥2.5%、20日涨幅∈(0,25%]）收盘确认后，<b>T+1 按开盘价直接买入</b>；不设高开上限、不设破位回避，买点价=c0 仅展示参考。</span></div>'
      + '<div class="lg-rule"><b class="lg-rk">💰 卖出</b><span><b>持有至信号日后第 5 个交易日收盘卖</b>（HOLD_DAYS=5，对齐启动强度回测）；不判盘中止损/目标，收益 = 到期收盘 / 买入开盘 − 1。</span></div>'
      + '<div class="lg-rule"><b class="lg-rk">🛑 大盘控仓</b><span>复用个股大盘三态闸门：off 空仓(0只) / light 减量(≤3只) / ok 正常(≤5只)；好≤5、坏不开仓。</span></div>'
      + '<div class="lg-rule"><b class="lg-rk">🔍 只记不拦</b><span>止损/目标（MA25 或 2×ATR 夹逼）仅展示；高开超限/开盘破位/盘中触止损/触目标只记诊断标记、不触发买卖，供攒够样本后按方案B评估是否加止盈止损。</span></div>'
      + '<div class="lg-rule"><b class="lg-rk">🗓 空仓日</b><span>D=0 归类「空仓日·无票选出」，不计入买入样本与胜率；2026-12-27 起累积，切换前不回补。</span></div>'
      + '</div></details>');
    if (!m || !m.cum) {
      h.push('<div class="sm-empty">待累积：新口径逐笔买卖从 2026-12-27 起记录，不编造。</div>');
      h.push('</div></div>');
      return h.join('');
    }
    var c = m.cum;
    var cat = m.category || {};
    /* 今日决策 + 归类整理（空仓日也归类记录，与个股「空仓也是操作」对齐） */
    h.push('<div class="sm-tip" style="margin-top:0;border-left:3px solid var(--amber);padding:8px 12px;font-weight:600">'
      + esc(m.decision || '待累积：暂无决策记录。') + '</div>');
    h.push('<div class="sm-tip">归类整理：信号日 ' + num(cat.total_days) + ' 天 · 空仓/无票 '
      + num(cat.empty_days) + ' 天 · 有票 ' + num(cat.pick_days) + ' 天 · 持仓中 '
      + num(cat.holding_days) + ' · 已了结 ' + num(cat.done_days) + ' 天</div>');
    if (!num(c.n_total)) {
      h.push('<div class="sm-empty">暂无已了结买入：空仓日已按日归类，待选出 D 买点并持有到期后计入逐笔战绩，不编造。</div>');
      h.push('</div></div>');
      return h.join('');
    }
    h.push('<div class="sm-kpis">'
      + '<div class="sm-kpi"><div class="k">已了结</div><div class="v">' + num(c.n_total) + '<small>笔</small></div></div>'
      + '<div class="sm-kpi"><div class="k">胜率</div><div class="v"><span class="' + cls((c.win_rate || 0) - 0.5) + '">' + pct(c.win_rate, 1) + '</span></div></div>'
      + '<div class="sm-kpi"><div class="k">均益</div><div class="v"><span class="' + cls(c.avg_ret) + '">' + pct(c.avg_ret) + '</span></div></div>'
      + '</div>');
    h.push('<div class="sm-tip">观察诊断（不触发买卖，供评估是否加止盈止损）：高开 ' + num(c.diag_highopen_n)
      + ' · 破位 ' + num(c.diag_break_n) + ' · 盘中触止损 ' + num(c.diag_sl_n)
      + ' · 触目标 ' + num(c.diag_tg_n) + ' 笔</div>');
    /* 逐笔明细折叠：默认收起，手机端不占屏 */
    var hist = (m.history || []).filter(function (d) {
      return (d.rows || []).some(function (r) { return r.ret != null; });
    });
    if (hist.length) {
      h.push('<details style="margin-top:10px"><summary style="cursor:pointer;font-size:13px;color:var(--ink-3)">'
        + '▸ 逐笔明细（' + hist.length + ' 个信号日，点击展开）</summary>');
      hist.forEach(function (d) {
        h.push('<div class="sm-tip" style="margin:6px 0 4px">信号日 ' + esc(d.signal_date)
          + ' → 买 ' + esc(d.buy_date) + ' · ' + num((d.summary || {}).buy_n) + '/'
          + num((d.summary || {}).pick_n) + ' 买入</div><div style="overflow-x:auto"><table class="sm-tbl">'
          + '<thead><tr><th class="l">名称</th><th>买入</th><th>卖出</th><th>收益</th></tr></thead><tbody>');
        (d.rows || []).filter(function (r) { return r.ret != null; }).forEach(function (r) {
          h.push('<tr><td class="l">' + esc(r.name) + '(' + esc(r.code) + ')</td>'
            + '<td>' + (r.open == null ? '—' : Number(r.open).toFixed(2)) + '</td>'
            + '<td>' + (r.exit_price == null ? '—' : Number(r.exit_price).toFixed(2)) + '</td>'
            + '<td class="' + cls(r.ret) + '">' + pct(r.ret) + '</td></tr>');
        });
        h.push('</tbody></table></div>');
      });
      h.push('</details>');
    }
    h.push('</div></div>');
    return h.join('');
  }

  /* ---------- 主体内容（两种模式共用） ---------- */
  function bodyHtml() {
    var period = (DATA && DATA.period) || {};
    var h = [];
    h.push(kpiHtml(DATA ? DATA.cum : {}));
    h.push('<div class="card"><div class="card-head"><h3>📊 按开仓时间汇总</h3>'
      + '<span class="sub">口径：按买入执行日归集 · 含持仓中批次</span></div>'
      + '<div class="card-body tight">');
    h.push(tabBar());
    h.push('<div data-smperiod>' + periodTable(period[TAB] || []) + '</div>');
    h.push('</div></div>');

    h.push('<div class="card" style="margin-top:12px"><div class="card-head"><h3>🗂 历史批次归档</h3>'
      + '<span class="sub">共 ' + num(DATA && DATA.history_n) + ' 批 · 点击月份展开</span></div>'
      + '<div class="card-body">');
    h.push(monthsHtml((DATA && DATA.months) || []));
    h.push('</div></div>');

    h.push('<div class="sm-tip">'
      + '<b>两套口径，请勿直接横比：</b><br>'
      + '① 上方「按开仓时间汇总」= 按<b>买入执行日</b>所在月归集，<b>含</b>仍持仓未了结的批次；<br>'
      + '② 下方「历史批次归档」= 按<b>信号日</b>所在月分组，当月小计<b>只算已了结</b>批次（持仓中不计入，避免虚增胜率）。<br>'
      + '因此同一月份两处「批次数」可能相同、但「买入数/胜率」不同，这是口径差异，不是数据错误。'
      + '</div>');
    /* 2560观察台账卡 + 逐笔买卖台账卡：另一套系统并列展示（不与选股战绩横比） */
    h.push(watchHtml(WATCH));
    h.push(ledgerHtml(LEDGER));
    return h.join('');
  }

  /* ---------- 事件绑定 + 数据加载（渲染进指定容器后调用） ---------- */
  function wire(root) {
    var bar = root.querySelector('[data-smtabs]');
    if (bar) {
      bar.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('.tab-item') : null;
        if (!btn) return;
        TAB = btn.getAttribute('data-p') || 'month';
        var body = root.querySelector('[data-smperiod]');
        if (body) {
          if (TAB === 'learn') renderLearn(body);
          else body.innerHTML = periodTable(((DATA || {}).period || {})[TAB] || []);
        }
        var all = bar.querySelectorAll('.tab-item');
        for (var i = 0; i < all.length; i++) {
          all[i].classList.toggle('active', all[i] === btn);
        }
      });
    }
  }

  function loadInto(root, onFail) {
    /* 并行取 2560 观察台账 + 2560 逐笔买卖台账（失败不影响主汇总） */
    WATCH = null;
    LEDGER = null;
    var watchP = fetch('./api/reports/m2560_watch_stats.json?_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    var ledgerP = fetch('./api/reports/m2560_ledger.json?_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    fetch('./api/reports/period_summary.json?_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) {
        DATA = d;
        return Promise.all([watchP, ledgerP]);
      })
      .then(function (arr) {
        WATCH = arr[0];
        LEDGER = arr[1];
        root.innerHTML = bodyHtml();
        wire(root);
      })
      .catch(function (err) {
        if (onFail) onFail(err);
        else root.innerHTML = '<div class="sm-empty">数据加载失败：' + esc(err.message)
          + '<br><br>请确认已运行 build_summary.py 生成 period_summary.json</div>';
      });
  }

  /* ============================================================
     模式一：SPA 内嵌栏目（由 app.js 调用）
     ============================================================ */
  var VIEW = {
    title: '周期总结',
    desc: '月度 / 季度 / 年度汇总 · 按月份归档历史批次',
    render: function () {
      injectCss();
      return '<div data-smroot><div class="sm-empty">加载中…</div></div>';
    },
    mount: function (reg) {
      var root = document.querySelector('[data-smroot]');
      if (!root) return;
      loadInto(root);
      /* 右上角刷新：重新拉线上加密汇总（遵守读 .enc 视图必须注册 onReload 的铁律） */
      if (reg) reg.onReload = function () {
        var el = document.querySelector('[data-smroot]');
        if (el) return loadInto(el);
      };
    }
  };

  /* ============================================================
     模式二：独立页（summary.html 直链，缓存兜底入口）
     ============================================================ */
  function standalone() {
    var root = document.getElementById('smRoot');
    if (!root) return;
    injectCss();
    /* 更新时间 + 版本水印 */
    var u = document.getElementById('smUpdated');
    var ver = document.getElementById('smVer');
    if (ver && window.__APP_VER__) ver.textContent = '· ' + window.__APP_VER__;

    /* 「回工作台」：清缓存后带版本参数跳主页（仅独立页需要） */
    var back = document.getElementById('smBack');
    if (back) {
      back.addEventListener('click', function (e) {
        e.preventDefault();
        var tip = document.getElementById('smBackTip');
        if (tip) tip.style.display = 'block';
        var fired = false;
        function go() {
          if (fired) return;
          fired = true;
          var v = (window.__APP_VER__ || '');
          location.href = './index.html?v=' + encodeURIComponent(v) + '&_fresh=' + Date.now();
        }
        var todo = 0;
        function tick() { if (--todo <= 0) go(); }
        if (navigator.serviceWorker) {
          todo++;
          navigator.serviceWorker.getRegistrations()
            .then(function (regs) {
              return Promise.all(regs.map(function (r) { return r.unregister(); }));
            }).then(tick, tick);
        }
        if (window.caches) {
          todo++;
          caches.keys()
            .then(function (ks) {
              return Promise.all(ks.map(function (k) { return caches.delete(k); }));
            }).then(tick, tick);
        }
        if (todo === 0) go();
        setTimeout(go, 900);
      });
    }

    loadInto(root, function () {});
    /* 拿到数据后回填更新时间 */
    var timer = setInterval(function () {
      if (DATA) {
        if (u) u.textContent = '数据更新：' + (DATA.updated || '—');
        clearInterval(timer);
      }
    }, 200);
    setTimeout(function () { clearInterval(timer); }, 8000);
  }

  /* ---------- 注册到全局视图表（app.js 的路由用） ----------
     ⚠️ 必须用裸标识符 V：views-market.js 里的 `const V = {}` 是全局词法绑定，
     不会挂到 window 上；app.js 的 V[key] 查的也是这个词法绑定。
     若误写 window.V.summary 会挂到另一个对象上 → 路由查不到 → 点击菜单回退首页。 */
  try {
    V.summary = VIEW;
  } catch (e) {
    window.V = window.V || {};
    window.V.summary = VIEW;
  }

  /* ---------- 启动：仅当页面里存在 #smRoot（独立页）时才自动渲染 ---------- */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', standalone);
  } else {
    standalone();
  }
})();
