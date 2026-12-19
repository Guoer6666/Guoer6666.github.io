/* ============================================================
   views-attribution.js · 选股归因（选中 vs 没选中）
   ------------------------------------------------------------
   读 /api/reports/compare_latest.json（compare_picks.py 产出，加密下发）
   展示：结论 → 因子对比表 → T+2 真实收益对比表 → 口径说明
   每交易日 16:40 自动更新；T+2 未到期只出因子对比，收益待到期。
   ============================================================ */
V.attribution = (() => {

  const TS = () => '?ts=' + Date.now();
  const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const fmtD = s => {
    if (!s || s.length < 10) return s || '';
    const d = new Date(s.slice(0, 10).replace(/-/g, '/'));
    return (d.getMonth() + 1) + '/' + d.getDate() + '(' + WD[d.getDay()] + ')';
  };
  /* avg_ret / win_rate 存的是「百分数数值」（如 -3.91 表示 -3.91%），直接加 % */
  const pct = v => (v == null || !isFinite(v)) ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(2) + '%';
  const num2 = v => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(2);
  const num3 = v => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(3);
  /* 收益红涨绿跌（A股习惯）；v 为百分数数值 */
  const retCls = v => (v == null || !isFinite(v)) ? '' : (v > 0 ? 'm26-c-up' : v < 0 ? 'm26-c-down' : '');
  /* 因子差：选中组更高标蓝(中性偏正)，更低标灰，不暗示好坏（评分无区分度是已知结论） */
  const diffTxt = v => (v == null || !isFinite(v)) ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(3);

  function render() {
    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">选股归因</h1>
          <p class="page-sub">被选中 vs 没被选中的过硬票对比 · 检验打分是否真有区分度 · 每交易日 16:40 更新</p>
        </div>
      </div>
      <div id="attrRoot" class="verify-root">
        <div class="m26-card"><div class="m26-loading">加载中…</div></div>
      </div>`;
  }

  function mount(reg) {
    const root = document.getElementById('attrRoot');
    if (!root) return;
    load(root);
    /* 右上角刷新：重新拉线上对比结果 */
    if (reg) reg.onReload = () => {
      const el = document.getElementById('attrRoot');
      if (el) return load(el);
    };
    const t = setInterval(() => { if (document.body.contains(root)) load(root); else clearInterval(t); }, 60000);
  }

  async function load(root) {
    let html = '';
    try {
      const r = await fetch('/api/reports/compare_latest.json' + TS(), { cache: 'no-store' });
      if (!r.ok) { throw new Error('HTTP ' + r.status); }
      const d = await r.json();
      if (!d || !d.date) {
        html = '<div class="m26-card"><div class="m26-empty">暂无归因数据。每日 16:10 选股跑批、16:40 归因对比后自动生成。</div></div>';
        root.innerHTML = html;
        return;
      }

      /* ① 头部概览 */
      html += '<div class="m26-card"><div class="m26-sec-t">📅 ' + fmtD(d.date) + ' 选股归因</div>'
        + '<div class="m26-stats">'
        + '<span class="m26-stat">过硬票 <b>' + (d.pool_n || 0) + '</b></span>'
        + '<span class="m26-stat">被选中 <b>' + (d.selected_n || 0) + '</b></span>'
        + '<span class="m26-stat">没选中 <b>' + (d.unselected_n || 0) + '</b></span>'
        + '<span class="m26-stat">生成 <b>' + UI.esc(d.generated || '') + '</b></span>'
        + '</div></div>';

      /* ② 结论 */
      html += '<div class="m26-card"><div class="m26-sec-t">🧭 区分度结论</div>'
        + '<div style="padding:10px 2px;line-height:1.7;font-size:13px">' + UI.esc(d.conclusion || '样本累积中，暂无结论。') + '</div></div>';

      /* ③ 因子对比表 */
      const fac = d.factors || [];
      if (fac.length) {
        html += '<div class="m26-card"><div class="m26-sec-t">🔬 因子对比（选中组 vs 没选中组均值）</div>'
          + '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px">'
          + '<thead><tr style="border-bottom:1px solid var(--line,#ddd)">'
          + '<th style="text-align:left;padding:6px 4px">因子</th>'
          + '<th style="text-align:right;padding:6px 4px">选中</th>'
          + '<th style="text-align:right;padding:6px 4px">没选中</th>'
          + '<th style="text-align:right;padding:6px 4px">差(选−未)</th>'
          + '</tr></thead><tbody>';
        fac.forEach(f => {
          html += '<tr style="border-bottom:1px solid rgba(128,128,128,.12)">'
            + '<td style="padding:6px 4px">' + UI.esc(f.factor) + '</td>'
            + '<td style="text-align:right;padding:6px 4px">' + num3(f.sel_avg) + '</td>'
            + '<td style="text-align:right;padding:6px 4px">' + num3(f.unsel_avg) + '</td>'
            + '<td style="text-align:right;padding:6px 4px;font-weight:600">' + diffTxt(f.diff) + '</td>'
            + '</tr>';
        });
        html += '</tbody></table></div>'
          + '<div class="sub" style="margin-top:8px;line-height:1.6">差为正=选中组该因子分更高。注意：打分饱和无区分度是已知结论，分高不等于涨得好，此表只回答"两组差在哪"。</div>'
          + '</div>';
      }

      /* ④ T+2 收益对比表 */
      const s = d.selected || {}, u = d.unselected || {};
      const rrow = (label, x) => {
        return '<tr style="border-bottom:1px solid rgba(128,128,128,.12)">'
          + '<td style="padding:6px 4px;font-weight:600">' + label + '</td>'
          + '<td style="text-align:right;padding:6px 4px">' + (x.bought == null ? '—' : x.bought) + '</td>'
          + '<td style="text-align:right;padding:6px 4px">' + (x.gap_skip == null ? '—' : x.gap_skip) + '</td>'
          + '<td style="text-align:right;padding:6px 4px">' + (x.break_skip == null ? '—' : x.break_skip) + '</td>'
          + '<td style="text-align:right;padding:6px 4px">' + (x.not_due == null ? '—' : x.not_due) + '</td>'
          + '<td style="text-align:right;padding:6px 4px">' + (x.no_data == null ? '—' : x.no_data) + '</td>'
          + '<td style="text-align:right;padding:6px 4px">' + pct(x.win_rate) + '</td>'
          + '<td style="text-align:right;padding:6px 4px;font-weight:600" class="' + retCls(x.avg_ret) + '">' + pct(x.avg_ret) + '</td>'
          + '<td style="text-align:right;padding:6px 4px" class="' + retCls(x.total_ret) + '">' + pct(x.total_ret) + '</td>'
          + '<td style="text-align:right;padding:6px 4px">' + (x.stop_out == null ? '—' : x.stop_out) + '</td>'
          + '</tr>';
      };
      html += '<div class="m26-card"><div class="m26-sec-t">💰 T+2 真实收益对比（按实盘铁律）</div>'
        + '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px">'
        + '<thead><tr style="border-bottom:1px solid var(--line,#ddd)">'
        + '<th style="text-align:left;padding:6px 4px">分组</th>'
        + '<th style="text-align:right;padding:6px 4px">买入</th>'
        + '<th style="text-align:right;padding:6px 4px">高开弃</th>'
        + '<th style="text-align:right;padding:6px 4px">破位弃</th>'
        + '<th style="text-align:right;padding:6px 4px">未到期</th>'
        + '<th style="text-align:right;padding:6px 4px">数据缺</th>'
        + '<th style="text-align:right;padding:6px 4px">胜率</th>'
        + '<th style="text-align:right;padding:6px 4px">每笔均</th>'
        + '<th style="text-align:right;padding:6px 4px">累计</th>'
        + '<th style="text-align:right;padding:6px 4px">止损</th>'
        + '</tr></thead><tbody>'
        + rrow('被选中', s) + rrow('没选中', u)
        + '</tbody></table></div></div>';

      /* ⑤ 全候选池打分验证（含被淘汰票，无偏样本）*/
      const fp = d.full_pool_analysis || null;
      if (fp) {
        const fpN = fp.n || 0;
        const fpStatus = fp.status || '无数据';
        const enough = fpN >= 30;
        html += '<div class="m26-card"><div class="m26-sec-t">🌐 全候选池打分验证（含被淘汰票）</div>';
        html += '<div class="m26-stats">'
          + '<span class="m26-stat">有效样本 <b>' + fpN + '</b></span>'
          + '<span class="m26-stat">状态 <b>' + UI.esc(fpStatus) + '</b></span>'
          + '</div>';
        if (!enough) {
          html += '<div style="padding:10px 2px;line-height:1.7;font-size:13px;color:var(--muted,#888)">'
            + '样本不足（' + fpN + ' &lt; 30），暂不能确认。全候选池数据从新交易日开始收集，需累积 30 笔有效收益后才做方向判断。</div>';
        } else {
          /* 因子 IC 表 */
          const ffs = fp.factors || [];
          if (ffs.length) {
            html += '<div style="overflow-x:auto;margin-top:8px"><table style="width:100%;border-collapse:collapse;font-size:12px">'
              + '<thead><tr style="border-bottom:1px solid var(--line,#ddd)">'
              + '<th style="text-align:left;padding:6px 4px">因子</th>'
              + '<th style="text-align:right;padding:6px 4px">Pearson IC</th>'
              + '<th style="text-align:right;padding:6px 4px">Spearman IC</th>'
              + '</tr></thead><tbody>';
            ffs.forEach(f => {
              html += '<tr style="border-bottom:1px solid rgba(128,128,128,.12)">'
                + '<td style="padding:6px 4px">' + UI.esc(f.factor) + '</td>'
                + '<td style="text-align:right;padding:6px 4px">' + diffTxt(f.pearson_ic) + '</td>'
                + '<td style="text-align:right;padding:6px 4px">' + diffTxt(f.spearman_ic) + '</td>'
                + '</tr>';
            });
            html += '</tbody></table></div>';
          }
          /* 分层单调 */
          const bands = fp.bands || {};
          ['score', 'shadow_score'].forEach(k => {
            const b = bands[k];
            if (b && (b.bands || []).length === 3) {
              const txt = b.bands.map(x => x.n + '笔 ' + pct(x.avg_ret * 100)).join(' → ');
              html += '<div style="padding:6px 2px;font-size:12px">' + UI.esc(k) + ' 三档均益：' + txt
                + ' · 单调 <b>' + (b.monotonic ? '是' : '否') + '</b></div>';
            }
          });
          /* 门槛有效性 */
          const ps = fp.passed || {};
          if (ps.passed_n != null) {
            html += '<div style="padding:6px 2px;font-size:12px">门槛区分：过硬 ' + ps.passed_n + ' 笔 ' + pct(ps.passed_avg * 100)
              + ' vs 淘汰 ' + ps.dropped_n + ' 笔 ' + pct(ps.dropped_avg * 100)
              + ' → 差 ' + pct(ps.diff * 100) + '</div>';
          }
          html += '<div style="padding:8px 2px;line-height:1.6;font-size:12px;color:var(--muted,#888)">'
            + UI.esc(fp.conclusion || '') + '</div>';
        }
        html += '<div class="sub" style="margin-top:8px;line-height:1.6">收益口径为纯价格收益 close(T+2)/close(c0)−1，非执行规则收益；IC/分层/门槛均为研究假设，显著性不足时不作切换依据。</div>'
          + '</div>';
      }

      /* ⑥ 口径说明 */
      html += '<div class="lg-foot" style="margin:4px 0 10px;line-height:1.7">'
        + '📍 本页做<b>严格选股归因</b>：把当天全部过硬票按"是否被选中"分两组对照。'
        + '收益按你的铁律算——买点=信号日收盘（高开1分即放弃）、开盘破位不买、T+2 卖出（触止损按止损价）。'
        + '当天名单要等第 2 个交易日收盘才有收益，<b>未到期只出因子对比</b>。'
        + '样本不足时不下区分度结论，避免小样本误判。数据源真实行情（新浪/腾讯日K），收盘对不上标"数据缺"不计收益。'
        + '</div>';

    } catch (e) {
      html = '<div class="m26-card"><div class="m26-empty" style="color:var(--red,#e5534c)">加载失败：' + UI.esc(e.message) + '</div></div>';
    }
    root.innerHTML = html || '<div class="m26-card"><div class="m26-empty">暂无数据</div></div>';
  }

  return { title: '选股归因', desc: '被选中 vs 没选中 · 打分区分度检验', render, mount };
})();
