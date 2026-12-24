/* ============================================================
   views-attribution.v6.js · 选股归因（极简总结 + 对比表 + 判定规则）
   ------------------------------------------------------------
   读 /api/reports/compare_latest.json（compare_picks.py 产出，加密下发）
   展示：
     ⭐ 每日归因总结 · 优化方向（测了哪些数据 / 得出结论 / 怎么优化 / 暂不能优化的原因缺点）
     → 区分度结论 → 因子对比表 → T+2 真实收益对比表 → 全候选池对比表 → 口径说明
   每交易日 16:40 归因对比 + 16:50 全池分析后自动更新；T+2 未到期只出因子对比。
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
  const num3 = v => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(3);
  const num4 = v => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(4);
  /* 收益红涨绿跌（A股习惯）；v 为百分数数值 */
  const retCls = v => (v == null || !isFinite(v)) ? '' : (v > 0 ? 'm26-c-up' : v < 0 ? 'm26-c-down' : '');
  /* 因子差：选中组更高标蓝(中性偏正)，更低标灰，不暗示好坏（评分无区分度是已知结论） */
  const diffTxt = v => (v == null || !isFinite(v)) ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(3);
  const icTxt = v => (v == null || !isFinite(v)) ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(4);
  /* 表格公共样式 */
  const TH = 'style="text-align:right;padding:6px 4px;white-space:nowrap"';
  const THL = 'style="text-align:left;padding:6px 4px;white-space:nowrap"';
  const TDL = 'style="padding:6px 4px;white-space:nowrap"';
  const TDR = 'style="text-align:right;padding:6px 4px;white-space:nowrap"';
  const TDRB = 'style="text-align:right;padding:6px 4px;white-space:nowrap;font-weight:600"';
  const TDLB = 'style="padding:6px 4px;white-space:nowrap;font-weight:600"';
  const TR = 'style="border-bottom:1px solid rgba(128,128,128,.12)"';
  const THEAD = '<thead><tr style="border-bottom:1px solid var(--line,#ddd)">';
  const TBL = '<div style="overflow-x:auto;margin-top:8px"><table style="width:100%;border-collapse:collapse;font-size:12px">';
  /* 状态徽章：样本不足/不下结论/未经验证 → 灰；已出/方向性 → 主题色 */
  const softTag = (txt, warn) => {
    if (!txt) return '';
    const c = warn ? 'color:var(--muted,#999);background:rgba(128,128,128,.1)'
                   : 'color:var(--pink,#ff7fa6);background:rgba(255,127,166,.12)';
    return '<span style="display:inline-block;padding:1px 6px;border-radius:4px;font-size:11px;' + c + ';white-space:nowrap">'
      + UI.esc(txt) + '</span>';
  };
  const isWarn = s => /不足|不下结论|未到期|假设|刹车|线索|观察|不判断|小/.test(String(s || ''));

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

  /* ⭐ 每日归因总结 · 优化方向（默认极简四行，详情折叠） */
  function summaryCard(sum) {
    if (!sum) return '';
    const brief = sum.brief || [];
    let h = '<div class="m26-card" style="border:1px solid var(--pink,#ff7fa6)">'
      + '<div class="m26-sec-t">⭐ 归因总结 <span style="font-weight:400;font-size:11px;color:var(--muted,#888)">' + fmtD(sum.date || '') + '</span></div>';
    if (brief.length) {
      h += brief.map(x => '<div style="display:flex;gap:8px;padding:5px 2px;border-bottom:1px solid rgba(128,128,128,.1);font-size:12px;line-height:1.55">'
        + '<b style="flex:none;color:var(--pink,#ff7fa6)">' + UI.esc(x.k) + '</b>'
        + '<span>' + UI.esc(x.v) + '</span></div>').join('');
    }
    const detail = summaryDetail(sum);
    if (detail) {
      h += '<details style="margin-top:8px"><summary style="font-size:12px;color:var(--muted,#888);cursor:pointer;user-select:none">点开看详细依据与优化方向 ▾</summary>'
        + detail + '</details>';
    }
    h += '</div>';
    return h;
  }

  /* 折叠区：四块完整明细（不默认占屏） */
  function summaryDetail(sum) {
    let h = '';
    const tested = sum.tested || [];
    if (tested.length) {
      h += '<div style="padding:10px 2px 2px;font-size:12px;font-weight:700">① 测了哪些数据</div>'
        + TBL + THEAD
        + '<th ' + THL + '>检验项</th><th ' + THL + '>样本</th><th ' + THL + '>日期</th><th ' + THL + '>状态</th>'
        + '</tr></thead><tbody>';
      tested.forEach(t => {
        h += '<tr ' + TR + '>'
          + '<td ' + TDLB + '>' + UI.esc(t.name) + '</td>'
          + '<td ' + TDL + '>' + UI.esc(t.sample) + '</td>'
          + '<td ' + TDL + '>' + UI.esc(t.date) + '</td>'
          + '<td ' + TDL + '>' + softTag(t.status, isWarn(t.status)) + '</td>'
          + '</tr>';
      });
      h += '</tbody></table></div>';
    }
    const concl = sum.conclusions || [];
    if (concl.length) {
      h += '<div style="padding:12px 2px 2px;font-size:12px;font-weight:700">② 得出什么结论</div>';
      concl.forEach(c => {
        h += '<div style="padding:8px 2px;border-bottom:1px solid rgba(128,128,128,.12)">'
          + '<div style="font-size:12px;font-weight:600;margin-bottom:3px">' + UI.esc(c.topic) + ' ' + softTag(c.confidence, isWarn(c.confidence)) + '</div>'
          + '<div style="font-size:12px;line-height:1.65">' + UI.esc(c.text) + '</div>'
          + '<div style="font-size:11px;color:var(--muted,#888);margin-top:2px">依据：' + UI.esc(c.evidence) + '</div>'
          + '</div>';
      });
    }
    const opts = sum.optimizations || [];
    if (opts.length) {
      h += '<div style="padding:12px 2px 2px;font-size:12px;font-weight:700">③ 怎么优化（研究方向 · 均未经实盘验证）</div>'
        + TBL + THEAD
        + '<th ' + THL + '>方向</th><th ' + THL + '>依据</th><th ' + THL + '>前置条件</th><th ' + THL + '>性质</th>'
        + '</tr></thead><tbody>';
      opts.forEach(o => {
        h += '<tr ' + TR + '>'
          + '<td ' + TDLB + '>' + UI.esc(o.direction) + '</td>'
          + '<td style="padding:6px 4px;white-space:normal;min-width:120px">' + UI.esc(o.basis) + '</td>'
          + '<td style="padding:6px 4px;white-space:normal;min-width:150px">' + UI.esc(o.condition) + '</td>'
          + '<td ' + TDL + '>' + softTag(o.tag, true) + '</td>'
          + '</tr>';
      });
      h += '</tbody></table></div>';
    }
    const blk = sum.blockers || [];
    if (blk.length) {
      h += '<div style="padding:12px 2px 2px;font-size:12px;font-weight:700">④ 暂时不能优化的原因与缺点</div>';
      blk.forEach(b => {
        h += '<div style="padding:8px 2px;border-bottom:1px solid rgba(128,128,128,.12)">'
          + '<div style="font-size:12px;font-weight:600;margin-bottom:3px">⚠ ' + UI.esc(b.reason) + '</div>'
          + '<div style="font-size:12px;line-height:1.65">' + UI.esc(b.detail) + '</div>'
          + '<div style="font-size:11px;color:var(--muted,#888);margin-top:2px">解除条件：' + UI.esc(b.unlock) + '</div>'
          + '</div>';
      });
    }
    /* ⑤ T+2 到期怎么判区分度（口径来自 compare_picks.py） */
    const jr = sum.judge_rule || null;
    if (jr) {
      h += '<div style="padding:12px 2px 2px;font-size:12px;font-weight:700">⑤ ' + UI.esc(jr.title || 'T+2 到期怎么判区分度') + '</div>'
        + '<div style="padding:6px 2px;font-size:12px;line-height:1.6">' + UI.esc(jr.due || '') + '</div>';
      const pairTbl = (title, rows) => {
        if (!rows || !rows.length) return '';
        let t = '<div style="padding:6px 2px 2px;font-size:12px;font-weight:600">' + title + '</div>'
          + TBL + THEAD + '<th ' + THL + '>条件</th><th ' + THL + '>处理 / 结论</th></tr></thead><tbody>';
        rows.forEach(r => {
          t += '<tr ' + TR + '><td style="padding:6px 4px;white-space:normal">' + UI.esc(r.cond) + '</td>'
            + '<td style="padding:6px 4px;white-space:normal">' + UI.esc(r.res) + '</td></tr>';
        });
        return t + '</tbody></table></div>';
      };
      h += pairTbl('单票收益怎么算（实盘铁律）', jr.trade);
      h += pairTbl('区分度判定表（两组均益差）', jr.criteria);
      if (jr.caveats && jr.caveats.length) {
        h += '<div style="padding:8px 2px 2px;font-size:12px;font-weight:600">局限（别当成铁证）</div>';
        jr.caveats.forEach(c => {
          h += '<div style="padding:4px 2px;font-size:11px;color:var(--muted,#888);line-height:1.6">· ' + UI.esc(c) + '</div>';
        });
      }
    }
    h += '<div class="sub" style="margin-top:8px;line-height:1.6">' + UI.esc(sum.disclaimer || '') + '</div>';
    return h;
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

      /* ⭐ 每日总结（置顶，一目了然） */
      html += summaryCard(d.summary || null);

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
          + TBL + THEAD
          + '<th ' + THL + '>因子</th>'
          + '<th ' + TH + '>选中</th>'
          + '<th ' + TH + '>没选中</th>'
          + '<th ' + TH + '>差(选−未)</th>'
          + '</tr></thead><tbody>';
        fac.forEach(f => {
          html += '<tr ' + TR + '>'
            + '<td ' + TDL + '>' + UI.esc(f.factor) + '</td>'
            + '<td ' + TDR + '>' + num3(f.sel_avg) + '</td>'
            + '<td ' + TDR + '>' + num3(f.unsel_avg) + '</td>'
            + '<td ' + TDRB + '>' + diffTxt(f.diff) + '</td>'
            + '</tr>';
        });
        html += '</tbody></table></div>'
          + '<div class="sub" style="margin-top:8px;line-height:1.6">差为正=选中组该因子分更高。注意：打分饱和无区分度是已知结论，分高不等于涨得好，此表只回答"两组差在哪"。</div>'
          + '</div>';
      }

      /* ④ T+2 收益对比表 */
      const s = d.selected || {}, u = d.unselected || {};
      const rrow = (label, x) => {
        return '<tr ' + TR + '>'
          + '<td ' + TDLB + '>' + label + '</td>'
          + '<td ' + TDR + '>' + (x.bought == null ? '—' : x.bought) + '</td>'
          + '<td ' + TDR + '>' + (x.gap_skip == null ? '—' : x.gap_skip) + '</td>'
          + '<td ' + TDR + '>' + (x.break_skip == null ? '—' : x.break_skip) + '</td>'
          + '<td ' + TDR + '>' + (x.not_due == null ? '—' : x.not_due) + '</td>'
          + '<td ' + TDR + '>' + (x.no_data == null ? '—' : x.no_data) + '</td>'
          + '<td ' + TDR + '>' + pct(x.win_rate) + '</td>'
          + '<td ' + TDRB + ' class="' + retCls(x.avg_ret) + '">' + pct(x.avg_ret) + '</td>'
          + '<td ' + TDR + ' class="' + retCls(x.total_ret) + '">' + pct(x.total_ret) + '</td>'
          + '<td ' + TDR + '>' + (x.stop_out == null ? '—' : x.stop_out) + '</td>'
          + '</tr>';
      };
      html += '<div class="m26-card"><div class="m26-sec-t">💰 T+2 真实收益对比（按实盘铁律）</div>'
        + TBL + THEAD
        + '<th ' + THL + '>分组</th>'
        + '<th ' + TH + '>买入</th>'
        + '<th ' + TH + '>高开弃</th>'
        + '<th ' + TH + '>破位弃</th>'
        + '<th ' + TH + '>未到期</th>'
        + '<th ' + TH + '>数据缺</th>'
        + '<th ' + TH + '>胜率</th>'
        + '<th ' + TH + '>每笔均</th>'
        + '<th ' + TH + '>累计</th>'
        + '<th ' + TH + '>止损</th>'
        + '</tr></thead><tbody>'
        + rrow('被选中', s) + rrow('没选中', u)
        + '</tbody></table></div></div>';

      /* ⑤ 全候选池打分验证（含被淘汰票，无偏样本）→ 对比表 */
      const fp = d.full_pool_analysis || null;
      if (fp) {
        const fpN = fp.n || 0;
        const fpStatus = fp.status || '无数据';
        const enough = fpN >= 30;
        html += '<div class="m26-card"><div class="m26-sec-t">🌐 全候选池打分验证 · 对比表（含被淘汰票）</div>';
        html += '<div class="m26-stats">'
          + '<span class="m26-stat">有效样本 <b>' + fpN + '</b></span>'
          + '<span class="m26-stat">状态 <b>' + UI.esc(fpStatus) + '</b></span>'
          + '</div>';
        if (!enough) {
          html += '<div style="padding:10px 2px;line-height:1.7;font-size:13px;color:var(--muted,#888)">'
            + '样本不足（' + fpN + ' &lt; 30），暂不能确认。全候选池数据从新交易日开始收集，需累积 30 笔有效收益后才做方向判断。</div>';
        } else {
          /* 表1：因子 IC 对比表 */
          const ffs = fp.factors || [];
          if (ffs.length) {
            html += '<div style="padding:8px 2px 2px;font-size:12px;font-weight:600">① 因子 IC 对比（Pearson / Spearman，越正=高分越涨）</div>'
              + TBL + THEAD
              + '<th ' + THL + '>因子</th>'
              + '<th ' + TH + '>Pearson IC</th>'
              + '<th ' + TH + '>Spearman IC</th>'
              + '<th ' + TH + '>样本</th>'
              + '</tr></thead><tbody>';
            ffs.forEach(f => {
              const hl = (f.factor === 'score' || f.factor === 'shadow_score');
              html += '<tr ' + TR + '>'
                + '<td ' + (hl ? TDLB : TDL) + '>' + UI.esc(f.factor) + '</td>'
                + '<td ' + (hl ? TDRB : TDR) + '>' + icTxt(f.pearson_ic) + '</td>'
                + '<td ' + (hl ? TDRB : TDR) + '>' + icTxt(f.spearman_ic) + '</td>'
                + '<td ' + TDR + '>' + (f.n == null ? '—' : f.n) + '</td>'
                + '</tr>';
            });
            html += '</tbody></table></div>';
          }
          /* 表2：三档分层均益对比表 */
          const bands = fp.bands || {};
          const bKeys = ['score', 'shadow_score'].filter(k => bands[k] && (bands[k].bands || []).length === 3);
          if (bKeys.length) {
            html += '<div style="padding:10px 2px 2px;font-size:12px;font-weight:600">② 三档分层均益对比（低→中→高，纯价格收益）</div>'
              + TBL + THEAD
              + '<th ' + THL + '>口径</th>'
              + '<th ' + TH + '>低档</th>'
              + '<th ' + TH + '>中档</th>'
              + '<th ' + TH + '>高档</th>'
              + '<th ' + TH + '>单调</th>'
              + '</tr></thead><tbody>';
            bKeys.forEach(k => {
              const b = bands[k];
              const cells = b.bands.map(x => '<td ' + TDR + ' class="' + retCls(x.avg_ret * 100) + '">'
                + pct(x.avg_ret * 100) + '<span style="color:var(--muted,#888);font-weight:400"> (' + x.n + ')</span></td>').join('');
              html += '<tr ' + TR + '>'
                + '<td ' + TDLB + '>' + UI.esc(k) + '</td>'
                + cells
                + '<td ' + TDR + '>' + (b.monotonic ? '是' : '否') + '</td>'
                + '</tr>';
            });
            html += '</tbody></table></div>';
          }
          /* 表3：门槛有效性对比表 */
          const ps = fp.passed || {};
          if (ps.passed_n != null) {
            html += '<div style="padding:10px 2px 2px;font-size:12px;font-weight:600">③ 门槛有效性对比（过硬 vs 淘汰）</div>'
              + TBL + THEAD
              + '<th ' + THL + '>分组</th>'
              + '<th ' + TH + '>笔数</th>'
              + '<th ' + TH + '>平均收益</th>'
              + '</tr></thead><tbody>'
              + '<tr ' + TR + '><td ' + TDLB + '>过硬（passed）</td>'
              + '<td ' + TDR + '>' + ps.passed_n + '</td>'
              + '<td ' + TDRB + ' class="' + retCls(ps.passed_avg * 100) + '">' + pct(ps.passed_avg * 100) + '</td></tr>'
              + '<tr ' + TR + '><td ' + TDLB + '>淘汰（dropped）</td>'
              + '<td ' + TDR + '>' + ps.dropped_n + '</td>'
              + '<td ' + TDRB + ' class="' + retCls(ps.dropped_avg * 100) + '">' + pct(ps.dropped_avg * 100) + '</td></tr>'
              + '<tr ' + TR + '><td ' + TDLB + '>差（过−淘）</td>'
              + '<td ' + TDR + '>—</td>'
              + '<td ' + TDRB + ' class="' + retCls(ps.diff * 100) + '">' + pct(ps.diff * 100) + '</td></tr>'
              + '</tbody></table></div>';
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
