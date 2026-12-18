'use strict';
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const P = window.Plot.PALETTE, S = window.Sheet;
  const fx = (v, d = 3) => (Number.isFinite(v) ? Number(v.toPrecision(d)).toString() : '–');
  const blank = S.blank;
  const numOf = (x) => { if (blank(x)) return NaN; const v = Number(String(x).replace(',', '.')); return Number.isFinite(v) ? v : NaN; };

  const SETTINGS = [['dQ', 'Level step dQ (%)', 1], ['spanLo', 'LOWESS span, lowest', 0.05], ['spanHi', 'LOWESS span, highest', 0.05], ['spanStep', 'Span step', 0.01]];
  const ADV = [['qStart', 'First level, Q_start (%)', 0.5], ['robustIter', 'LOWESS robustness iterations', 1], ['reachMin', 'Min. fraction of spans reaching a level', 0.05]];
  const state = {
    info: null, settings: null, model: S.newModel(), view: 'release', legendPos: {}, costOpt: { pts: 'time', ylog: false, band: true }, ver: 0, path: null,
    kin: { models: { zero: true, first: true, higuchi: true, hixson: true, kp: true, sahlin: true, weibull: true, baker: false, hopfenberg: false }, weightMode: 'none', lag: false, fixQmax: false, maxIter: 200, band: 'conf', view: 'fits', gof: 'r2', overrides: {}, custom: { on: false, expr: '', start: {} }, range: { mtc: { mode: 'all', value: '' }, fit: { mode: 'all', value: '' }, limits: { higuchi: '60', kp: '60' }, mtcBy: {} } },
    run: null, fits: {}, fitSet: null, openTiles: {}, runError: null, busy: false, undo: [], redo: [], last: '',
  };
  let sheet = null;
  const bodyW = () => Math.max(380, Math.min($('#layout').classList.contains('full') ? 1100 : 900, $('#viewBody').clientWidth - 30));
  const gidx = (id) => Math.max(0, state.model.groups.findIndex((g) => g.id === id));
  const colorOf = (id) => P[gidx(id) % P.length];
  const setStatus = (t) => { $('#status').textContent = t || ''; };
  const stale = (r) => r && r.ver !== state.ver;

  // ---- data access ------------------------------------------------------------------------------
  function groupInfo(g) {
    const rows = [];
    state.model.times.forEach((t, r) => { if (!blank(g.release[r]) || !blank(g.sd[r])) rows.push(r); });
    const has = g.release.some((x) => !blank(x));
    const errors = []; let needSd = false;
    if (!has) return { g, has, errors, needSd, needN: false, pts: [] };
    const pts = [];
    rows.forEach((r) => {
      const t = numOf(state.model.times[r]), m = numOf(g.release[r]);
      if (blank(g.release[r])) return;
      if (!Number.isFinite(m)) { errors.push(`Row ${r + 1}: release "${g.release[r]}" is not a number.`); return; }
      if (!Number.isFinite(t)) { errors.push(`Row ${r + 1}: time is missing or not a number.`); return; }
      if (t < 0 || m < 0) errors.push(`Row ${r + 1}: negative values are not allowed.`);
      let sd = numOf(g.sd[r]);
      if (!blank(g.sd[r]) && !Number.isFinite(sd)) errors.push(`Row ${r + 1}: SD "${g.sd[r]}" is not a number.`);
      if (!Number.isFinite(sd) && t === 0) sd = 0;
      if (!Number.isFinite(sd)) needSd = true;
      pts.push({ r, t, m, sd });
    });
    const times = pts.map((p) => p.t);
    if (new Set(times).size !== times.length) errors.push('Two rows have the same time.');
    if (pts.length < 3) errors.push('At least 3 time points are needed.');
    return { g, has, errors, needSd, needN: blank(g.nrep), noCI: needSd || blank(g.nrep), pts };
  }
  const dataGroups = () => state.model.groups.map(groupInfo).filter((x) => x.has);
  // Data range: keep points up to a release limit (stop at the first point above it) or a time limit. The t = 0 row is always kept.
  function rangeVal(r) { const v = parseFloat(String(r.value).replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : null; }
  function cutPts(pts, r) {
    const v = rangeVal(r); if (r.mode === 'all' || v === null) return pts;
    const out = []; for (const p of pts) { if (p.t > 0 && (r.mode === 'q' ? p.m > v : p.t > v)) break; out.push(p); } return out;
  }
  const mtcCfg = (gid) => ((state.kin.range || {}).mtcBy || {})[gid] || { on: true, tmax: null };
  function toProfiles(forFit) {
    return dataGroups().filter((x) => forFit || mtcCfg(x.g.id).on).map((x) => ({
      id: x.g.id, name: x.g.name, mode: 'A', include: true, n: blank(x.g.nrep) ? (forFit ? 1 : null) : Number(x.g.nrep),
      rows: (forFit ? x.pts : x.pts.filter((p) => !mtcCfg(x.g.id).tmax || p.t <= mtcCfg(x.g.id).tmax)).map((p) => [p.t, p.m, Number.isFinite(p.sd) ? p.sd : (forFit ? 0 : ''), '']),
    }));
  }

  // ---- figures ----------------------------------------------------------------------------------
  const H = (W) => Math.round(W * 0.62);
  function releaseFigure(W = bodyW()) {
    const series = [], ns = new Set(); let anySd = false;
    state.model.groups.forEach((g, gi) => {
      const x = groupInfo(g); if (!x.pts.length) return;
      const pts = x.pts.slice().sort((a, b) => a.t - b.t);
      const has = pts.some((p) => p.sd > 0); anySd = anySd || has; if (!blank(g.nrep)) ns.add(Number(g.nrep));
      series.push({ x: pts.map((p) => p.t), y: pts.map((p) => p.m), sdy: has ? pts.map((p) => (p.sd > 0 ? p.sd : 0)) : undefined, points: true, color: P[gi % P.length], name: g.name });
    });
    if (!series.length) return null;
    const foot = [anySd ? `Mean ± SD  |  n = ${ns.size ? [...ns].sort((a, b) => a - b).join(' / ') : 'not entered'}` : 'Means only (no SD entered)'];
    return { name: 'release_profiles', svg: window.Plot.plot({ width: W, height: H(W), title: 'Drug release profiles', xlabel: 'Time (min)', ylabel: 'Released (%)', ymin: 0, series, footnote: foot, legend: state.legendPos.release }) };
  }
  function footLines(run) {
    const Sx = run.settings;
    const tr = run.ids.map((id, k) => [run.results[k].name, mtcCfg(id)]).filter(([, c]) => c.tmax);
    if (Sx.source === 'raw') return ['Observed data only (no smoothing, no interpolation): cost = Δt/ΔQ between consecutive sampling points, plotted at the mean amount of the two points.'];
    const L = [...(state.costOpt.pts === 'time' ? [] : [`dQ = ${Sx.dQ}%, Q_start = ${Sx.qStart}%`]), `LOWESS spans ${Sx.spanLo}–${Sx.spanHi} (step ${Sx.spanStep}), isotonic regression, monotone cubic t(Q)`];
    if (tr.length) L.push(`truncated at: ${tr.map(([n, c]) => `${n} ${c.tmax} min`).join(', ')}`);
    L.push(`Points: ${CW(Sx)} over spans; error bars: min to max across spans (sensitivity to the smoothing choice, not a confidence interval).`);
    return L;
  }
  /** Model-free cost points of one result, as the Cost tab draws them (sampling times or dQ grid, min-max error bars). */
  function costSeries(r, col, withFlags) {
    const o = state.costOpt, out = [];
    if (o.pts === 'time') {
      const sh = r.byTime.filter((x) => x.shown && Number.isFinite(x.c));
      out.push({ x: sh.map((x) => x.q), y: sh.map((x) => x.c), ...(o.band && !r.raw ? { eylo: sh.map((x) => x.c_lo), eyhi: sh.map((x) => x.c_hi) } : {}), color: col, name: r.name, points: true });
    } else {
      const sh = r.table.filter((t) => t.shown);
      out.push({ x: sh.map((t) => t.q_mid), y: sh.map((t) => t.c), ...(o.band && !r.raw ? { eylo: sh.map((t) => t.c_lo), eyhi: sh.map((t) => t.c_hi) } : {}), color: col, name: r.name, points: true });
      const fl = sh.filter((t) => t.plateau_flag);
      if (withFlags && fl.length) out.push({ x: fl.map((t) => t.q_mid), y: fl.map((t) => t.c), line: false, points: true, hollow: true, color: col, noLabel: true, r: 4.5 });
    }
    return out;
  }
  function mtcFigure(run, W = bodyW()) {
    const o = state.costOpt, series = [];
    const byTime = o.pts === 'time';
    run.results.forEach((r, i) => { series.push(...costSeries(r, colorOf(run.ids[i]), true)); });
    const foot = footLines(run);
    foot.push(byTime ? 'Points: the sampling times. x = smoothed amount released at that time; y = Δt/ΔQ across the neighbouring sampling times of the smoothed curve (mean over spans).' : 'Points: the dQ grid. Open markers: within 1 percentage point of the curve’s top (time-to-reach is unreliable there).');
    return { name: 'cost_curves', svg: window.Plot.plot({ width: W, height: H(W), title: 'Marginal time-cost (cost per % released)', xlabel: byTime ? 'Amount released at the sampling time, Q (%)' : 'Amount released, Q (%)', ylabel: 'Cost c (min per %)', yLog: o.ylog, ...(o.ylog ? {} : { ymin: 0 }), series, footnote: foot, legend: state.legendPos.cost }) };
  }
  const costOptBar = () => { const o = state.costOpt, sel = (k, opts) => `<select data-copt="${k}">${opts.map(([v, l]) => `<option value="${v}"${String(o[k]) === String(v) ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    return `<div class="row" style="gap:14px;margin:0 0 6px;flex-wrap:wrap"><label>Points ${sel('pts', [['time', 'at the sampling times'], ['grid', 'on the dQ grid']])}</label><label>Cost axis ${sel('ylog', [[false, 'linear'], [true, 'log']])}</label><label>Error bars (min–max across spans) ${sel('band', [[false, 'hidden'], [true, 'shown']])}</label></div>`; };
  function shapeFigure(run, W = bodyW()) {
    const series = run.results.map((r, i) => { const pp = run.cmp.perProfile[i].normalised; return { x: pp.mid, y: pp.c, lo: pp.lo, hi: pp.hi, color: colorOf(run.ids[i]), name: r.name, points: true }; });
    return { name: 'cost_shape', svg: window.Plot.plot({ width: W, height: H(W), title: 'Normalised cost shape, c / c_ref (common levels)', xlabel: 'Amount released, Q (%)', ylabel: 'c / c(first common level)', yLog: true, hlines: [1], series, footnote: footLines(run), legend: state.legendPos.shape }) };
  }
  function fitSetGroups() {
    const gs = dataGroups(); if (!state.fitSet) state.fitSet = gs.map((x) => x.g.id);
    return gs.filter((x) => state.fitSet.includes(x.g.id));
  }
  function fitModelIds() {
    const ids = new Set(); fitSetGroups().forEach((x) => { const fr = state.fits[x.g.id]; if (fr) fr.result.fits.forEach((f) => { if (f.ok) ids.add(f.id); }); });
    return [...ids].sort((a, b) => (a === 'custom') - (b === 'custom') || Object.keys(state.info.models).indexOf(a) - Object.keys(state.info.models).indexOf(b));
  }
  /** One small panel per model; every selected formulation is drawn in its own colour inside the panel. */
  function fitPanel(mid, kind, W) {
    const series = [], foot = []; let title = '';
    fitSetGroups().forEach((x) => {
      const fr = state.fits[x.g.id]; if (!fr) return;
      const f = fr.result.fits.find((q) => q.id === mid && q.ok); if (!f) return;
      title = f.name; const col = colorOf(x.g.id), inp = fr.inputs, hasSd = inp.s.some((v) => v > 0);
      if (kind === 'fits') {
        const used = new Set(f.tFit), tLast = Math.max(...f.tFit);
        const ix = inp.t.map((v, i) => i), u = ix.filter((i) => used.has(inp.t[i]) || inp.t[i] <= 0), ex = ix.filter((i) => !used.has(inp.t[i]) && inp.t[i] > 0);
        series.push({ x: u.map((i) => inp.t[i]), y: u.map((i) => inp.m[i]), sdy: hasSd ? u.map((i) => inp.s[i]) : undefined, line: false, points: true, color: col, r: 3 });
        if (ex.length) series.push({ x: ex.map((i) => inp.t[i]), y: ex.map((i) => inp.m[i]), line: false, points: true, color: col, r: 3, hollow: true });
        const b = state.kin.band, c = f.curve, k = c.t.findIndex((v) => v > tLast), cut1 = k < 0 ? c.t.length : k;
        const lo = b === 'pred' && c.plo ? c.plo : b !== 'none' ? c.clo : null, hi = b === 'pred' && c.phi ? c.phi : b !== 'none' ? c.chi : null;
        series.push({ x: c.t.slice(0, cut1 + 1), y: c.q.slice(0, cut1 + 1), lo: lo ? lo.slice(0, cut1 + 1) : undefined, hi: hi ? hi.slice(0, cut1 + 1) : undefined, color: col, width: 1.6, name: x.g.name });
        if (cut1 < c.t.length - 1) series.push({ x: c.t.slice(cut1), y: c.q.slice(cut1), color: col, width: 1.3, dash: '5,4' });
      } else if (kind === 'resid') {
        series.push({ x: f.tFit, y: f.residuals, line: false, points: true, color: col, r: 3, name: x.g.name });
      } else {
        const ri = state.run ? state.run.ids.indexOf(x.g.id) : -1;
        let cap = Infinity;
        if (ri >= 0 && !stale(state.run)) {
          const ds = costSeries(state.run.results[ri], col, false);
          ds.forEach((q) => { q.line = false; q.r = 3; delete q.name; series.push(q); });
          if (!state.costOpt.ylog) { const top = ds.flatMap((q) => q.eyhi || q.y || []).filter(Number.isFinite); if (top.length) cap = Math.max(...top) * 1.6; }
        }
        if (f.cost && f.cost.Q.length) {
          const keep = f.cost.Q.map((_, k) => f.cost.c[k] <= cap);
          series.push({ x: f.cost.Q.filter((_, k) => keep[k]), y: f.cost.c.filter((_, k) => keep[k]), color: col, width: 1.5, dash: f.cost.analytic ? '' : '6,3', name: x.g.name });
        }
      }
      if (mid === 'kp' && f.params && f.params.kKP) { const P = f.params, g4 = (v) => (Number.isFinite(v) ? +Number(v).toPrecision(4) : '–'); foot.push(`${x.g.name}: Q = ${g4(P.kKP.value)} · ${P.Tlag && P.Tlag.value > 0 ? '(t − ' + g4(P.Tlag.value) + ')' : 't'}^${g4(P.n.value)}   (N ${f.N}${f.cut ? ', ' + (f.cut.mode === 'q' ? '≤' + f.cut.value + '%' : '≤' + f.cut.value + ' min') : ''}, R²adj ${fx(f.r2adj, 4)})`); return; }
      foot.push(`${x.g.name}: N ${f.N}${f.cut ? `, ${f.cut.mode === 'q' ? '≤' + f.cut.value + '%' : '≤' + f.cut.value + ' min'}` : ''}  R²adj ${fx(f.r2adj, 4)}  RMSE ${fx(f.rmse, 3)}  AICc ${fx(f.aicc, 4)}`);
    });
    if (!series.length) return null;
    const yAll = series.filter((q) => q.line === false).flatMap((q) => q.y || []).filter(Number.isFinite);
    const base = { width: W, height: Math.round(W * 0.78), title, legend: state.legendPos[`${kind === 'fits' ? 'fit' : kind === 'resid' ? 'residuals' : 'fitcost'}_${mid}`], series, footnote: foot };
    const svg = kind === 'fits' ? window.Plot.plot({ ...base, xlabel: 'Time (min)', ylabel: 'Released (%)', ymin: 0, ymax: Math.max(100, ...yAll) })
      : kind === 'resid' ? window.Plot.plot({ ...base, xlabel: 'Time (min)', ylabel: 'Residual (pp)', hlines: [0] })
      : window.Plot.plot({ ...base, xlabel: state.costOpt.pts === 'time' ? 'Amount released at the sampling time, Q (%)' : 'Amount released, Q (%)', ylabel: 'Cost c (min per %)', yLog: state.costOpt.ylog, ...(state.costOpt.ylog ? {} : { ymin: 0 }) });
    return { name: `${kind === 'fits' ? 'fit' : kind === 'resid' ? 'residuals' : 'fitcost'}_${mid}`, svg };
  }
  function fitGrid(kind) {
    const avail = $('#viewBody').clientWidth - 30, cols = avail < 900 ? 2 : avail < 1450 ? 3 : 4, W = Math.max(280, Math.floor((avail - 14 * (cols - 1) - 26 * cols) / cols));
    const panels = fitModelIds().map((m) => fitPanel(m, kind, W)).filter(Boolean);
    const leg = fitSetGroups().map((x) => `<span class="lg"><i style="background:${colorOf(x.g.id)}"></i>${esc(x.g.name)}</span>`).join('');
    const note = kind === 'fits' ? `Filled points were used in the fit, open points were left out by the data range, dashed lines extrapolate beyond it. Points: mean${fitSetGroups().some((x) => state.fits[x.g.id] && state.fits[x.g.id].inputs.s.some((v) => v > 0)) ? ' ± SD' : ''}. Line: fitted model.${state.kin.band === 'none' ? '' : state.kin.band === 'pred' ? ' Shaded: 95% prediction band (unweighted fits).' : ' Shaded: 95% confidence band of the fitted curve.'}`
      : kind === 'resid' ? 'Residual = observed − fitted, in percentage points. A pattern, not a few large values, means the model does not describe the shape.'
      : 'Lines: cost implied by each fitted model (dashed = numerical). Points: the model-free cost from the Cost tab, drawn the same way (mean over spans, error bars min–max across spans), if calculated. On a linear axis the model lines are cut off above 1.6 × the highest model-free value, because a model cost can grow without bound near its plateau. A lag time drops out of c(Q).';
    return `<div class="note">${note}</div><div class="grid2" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${panels.map((f) => box(f, f.name)).join('')}</div>`;
  }
  const figStore = {};
  function box(f, key) { figStore[f.name] = f.svg; return `<div class="plotbox" data-key="${esc(key)}"><div class="tools"><button data-svg="${esc(f.name)}">SVG</button><button data-png="${esc(f.name)}">PNG</button></div>${f.svg}</div>`; }
  document.addEventListener('click', async (e) => {
    const s = e.target.closest('[data-svg]'), p = e.target.closest('[data-png]');
    if (s) await window.api.saveBinary({ defaultName: `${s.dataset.svg}.svg`, filters: [{ name: 'SVG', extensions: ['svg'] }], text: figStore[s.dataset.svg] });
    if (p) await window.api.saveBinary({ defaultName: `${p.dataset.png}.png`, filters: [{ name: 'PNG', extensions: ['png'] }], base64: await window.Plot.toPng(figStore[p.dataset.png], 300) });
  });

  // The legend can be dragged; on release it snaps to the top, right, left or bottom of the plot.
  function enableLegendDrag(root) {
    root.querySelectorAll('.plotbox').forEach((bx) => {
      const svg = bx.querySelector('svg'), key = bx.dataset.key; if (!svg) return; let cur = null;
      const scale = () => { const r = svg.getBoundingClientRect(); return (svg.viewBox.baseVal.width || r.width) / r.width; };
      svg.addEventListener('pointerdown', (e) => { const g = e.target.closest('.plotlegend'); if (!g) return; cur = { g, x0: e.clientX, y0: e.clientY, k: scale(), dx: 0, dy: 0 }; g.setPointerCapture(e.pointerId); e.preventDefault(); });
      svg.addEventListener('pointermove', (e) => { if (!cur) return; cur.dx = (e.clientX - cur.x0) * cur.k; cur.dy = (e.clientY - cur.y0) * cur.k; cur.g.setAttribute('transform', `translate(${cur.dx} ${cur.dy})`); });
      svg.addEventListener('pointerup', () => {
        if (!cur) return; const { g, dx, dy } = cur; cur = null;
        if (Math.abs(dx) + Math.abs(dy) < 4) { g.removeAttribute('transform'); return; }
        const b = g.getBBox(), px = +svg.dataset.px, py = +svg.dataset.py, pw = +svg.dataset.pw, ph = +svg.dataset.ph;
        const nx = (b.x + dx + b.width / 2 - (px + pw / 2)) / (pw / 2), ny = (b.y + dy + b.height / 2 - (py + ph / 2)) / (ph / 2);
        state.legendPos[key] = Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'right' : 'left') : (ny > 0 ? 'bottom' : 'top');
        renderView();
      });
    });
  }

  // ---- views ------------------------------------------------------------------------------------
  function renderView() {
    const c = $('#viewBody'); if (!c.clientWidth) return; const st = c.scrollTop;
    const keyed = () => { const seen = {}; return [...c.querySelectorAll('details')].map((d) => { const k = ((d.querySelector('summary') || {}).textContent || '').trim(); seen[k] = (seen[k] || 0) + 1; return [k + '#' + seen[k], d]; }); };
    keyed().forEach(([k, d]) => { state.openTiles[k] = d.open; });        // remember what the user opened or closed
    try { ({ release: viewRelease, cost: viewCost, models: viewModels }[state.view])(c); }
    catch (e) { console.error(e); c.innerHTML = `<div class="errbox"><b>This view could not be drawn.</b> ${esc(String(e.message || e))}<br>Your data is unaffected. Try recalculating, or reopen the project.</div>`; }
    keyed().forEach(([k, d]) => { if (k in state.openTiles) d.open = state.openTiles[k]; });
    enableLegendDrag(c); c.scrollTop = st;
  }
  function viewRelease(c) {
    const f = releaseFigure();
    c.innerHTML = f ? box(f, 'release') + '<p class="note">Click <b>± ▸</b> on a column header to add SD and the number of replicates; error bars appear automatically. Drag the legend to move it; it snaps to the top, right, left or bottom of the chart.</p>'
      : '<div class="empty"><b>Type or paste your data into the sheet.</b><br>Time in the first column, release (%) next to it.<br>The chart appears here as you type.</div>';
  }
  function staleBar(what, id) { return `<div class="stale">The data or settings changed after this ${what} was calculated. <button class="primary" id="${id}">Recalculate</button></div>`; }

  function checkCard(forWhat) {
    const gs = dataGroups(); const items = [];
    if (!gs.length) return '<div class="empty"><b>No data yet.</b><br>Enter time and release (%) in the sheet first.</div>';
    let nInputs = '', needSd = false, any = false;
    gs.forEach((x) => {
      if (forWhat === 'mtc' && !mtcCfg(x.g.id).on) return;
      x.errors.forEach((m) => { items.push(`<b>${esc(x.g.name)}</b>: ${esc(m)}`); any = true; });
      if (forWhat === 'mtc') {
      }
    });
    if (!any) return '';
    return `<div class="errbox"><b>Before calculating</b><ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>
</div>`;
  }
  function bindCheck(c) {
    const b = $('#showSd', c); if (b) b.onclick = () => { state.model.groups.forEach((g, i) => sheet.setExpanded(i, true)); renderView(); };
    c.querySelectorAll('[data-fillN]').forEach((inp) => inp.addEventListener('change', () => {
      const v = inp.value.trim(); if (!/^\d+$/.test(v) || +v < 1) return;
      state.model.groups.find((g) => g.id === inp.dataset.filln).nrep = v; sheet.rebuild(); onEdit('n'); onCommit(); renderView();
    }));
  }


  /** Data-range selector: all data, up to a release limit, or up to a time limit. */
  function rangeRow(which, note) {
    const r = state.kin.range[which];
    const kept = dataGroups().map((x) => { const k = which === 'mtc' ? cutPts(x.pts, r) : x.pts; const last = k[k.length - 1]; const nn = k.filter((p) => p.t > 0).length; return `${esc(x.g.name)}: ${nn} of ${x.pts.filter((p) => p.t > 0).length} points${last ? ` (to ${last.t} min, ${fx(last.m, 3)}%)` : ''}${nn < 3 ? ' <b>too few</b>' : ''}`; });
    return `<div class="row rangerow" data-range="${which}"><label>Data range <select data-rmode><option value="all" ${r.mode === 'all' ? 'selected' : ''}>All data</option><option value="q" ${r.mode === 'q' ? 'selected' : ''}>Up to % released</option><option value="t" ${r.mode === 't' ? 'selected' : ''}>Up to time</option></select></label>
      <input data-rval type="number" min="0" step="any" style="width:80px" value="${esc(r.value)}" ${r.mode === 'all' ? 'disabled' : ''}><span class="note" style="margin:0">${r.mode === 't' ? 'min' : r.mode === 'q' ? '%' : ''}</span></div>
      <div class="note">${note} ${which === 'mtc' ? kept.join(' · ') : ''}</div>`;
  }
  function bindRange(c) {
    c.querySelectorAll('[data-range]').forEach((row) => {
      const r = state.kin.range[row.dataset.range], md = row.querySelector('[data-rmode]'), vl = row.querySelector('[data-rval]');
      const apply = () => { r.mode = md.value; r.value = vl.value; state.ver++; renderView(); };
      md.onchange = () => { if (md.value !== 'all' && !rangeVal({ value: vl.value })) vl.value = md.value === 'q' ? '80' : ''; apply(); };
      vl.onchange = apply;
    });
  }

  /** Per-curve MTC set-up: which curves to transform and where each is truncated. */
  const NEAR_PLATEAU = 'Near a plateau the release gained per unit time, dQ, approaches zero, so the cost dt/dQ grows without bound and any noise in the fitted curve is amplified. End each curve where it starts to level off; the “near ceiling” flags help to judge where.';
  function mtcTable() {
    const gs = dataGroups();
    const rows = gs.map((x) => {
      const cf = mtcCfg(x.g.id), pts = x.pts.filter((p) => p.t > 0), kept = pts.filter((p) => !cf.tmax || p.t <= cf.tmax), last = kept[kept.length - 1];
      return `<tr class="${cf.on ? '' : 'dim'}"><td><input type="checkbox" data-mon="${x.g.id}" ${cf.on ? 'checked' : ''}></td><td class="l"><i class="dot" style="background:${colorOf(x.g.id)}"></i>${esc(x.g.name)}</td>
        <td class="l"><select data-mcut="${x.g.id}" ${cf.on ? '' : 'disabled'}><option value="">All points</option>${pts.map((p) => `<option value="${p.t}" ${cf.tmax === p.t ? 'selected' : ''}>up to ${p.t} min (${fx(p.m, 3)}%)</option>`).join('')}</select></td>
        <td>${kept.length} of ${pts.length}${kept.length < 3 ? ' <b>too few</b>' : ''}</td><td>${last ? fx(last.m, 3) + '%' : '–'}</td></tr>`;
    }).join('');
    return `<div class="card"><h3 style="margin-top:0">Curves to transform</h3><div class="tablewrap"><table class="data"><thead><tr><th></th><th class="l">Curve</th><th class="l">Last point used</th><th>Points used</th><th>Release at last point</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="row" style="align-items:center;margin-top:6px"><span class="note" style="margin:0">Set every curve to the last point at or below</span><input id="mbulkv" type="number" min="1" max="100" step="any" style="width:70px" value="${esc(state.mbulk || '80')}"><span class="note" style="margin:0">% released</span><button id="mbulk">Apply to all</button><button id="mall">Use all points</button></div>
      <div class="note">${NEAR_PLATEAU}</div></div>`;
  }
  function bindMtcTable(c) {
    const set = (gid, v) => { (state.kin.range.mtcBy = state.kin.range.mtcBy || {})[gid] = { ...mtcCfg(gid), ...v }; state.ver++; renderView(); };
    c.querySelectorAll('[data-mon]').forEach((i) => { i.onchange = () => set(i.dataset.mon, { on: i.checked }); });
    c.querySelectorAll('[data-mcut]').forEach((i) => { i.onchange = () => set(i.dataset.mcut, { tmax: i.value === '' ? null : Number(i.value) }); });
    const b = $('#mbulk'), a = $('#mall'); if (!b) return;
    b.onclick = () => { const v = parseFloat($('#mbulkv').value); if (!(v > 0)) return; state.mbulk = String(v);
      dataGroups().forEach((x) => { const k = []; for (const p of x.pts) { if (p.t > 0 && p.m > v) break; k.push(p); } const last = k.filter((p) => p.t > 0).pop() || x.pts.find((p) => p.t > 0); state.kin.range.mtcBy[x.g.id] = { ...mtcCfg(x.g.id), tmax: last ? last.t : null }; });
      state.ver++; renderView(); };
    a.onclick = () => { dataGroups().forEach((x) => { state.kin.range.mtcBy[x.g.id] = { ...mtcCfg(x.g.id), tmax: null }; }); state.ver++; renderView(); };
  }

  const UNC_S = 'Range across the LOWESS smoothing spans tested (minimum to maximum); a sensitivity to the smoothing choice, not a confidence interval.';
  const UNC_R = 'Computed directly from the measured points; there is no smoothing, so there is no range.';
  let UNC = UNC_S;
  function anchorCell(l) {
    if (!l) return '<td class="note">–</td>';
    if (!l.reached) return `<td><span class="tag warn">not reached</span><div class="note">${Number.isFinite(l.reach) ? `${Math.round(l.reach * 100)}% of spans reach Q = ${fx(l.Q, 3)}%` : `curve does not reach Q = ${fx(l.Q, 3)}%`}</div></td>`;
    const unc = Number.isFinite(l.lo) ? `<div class="note">range ${fx(l.lo, 3)}–${fx(l.hi, 3)}</div>` : '<div class="note">no interval</div>';
    return `<td>${fx(l.c, 3)}<div class="note">Q = ${fx(l.Q, 3)}%${l.isLast ? ' (last supported)' : ''}</div>${unc}${l.nearCeiling ? '<div><span class="tag warn">near ceiling</span></div>' : ''}</td>`;
  }
  // ---- results: a values-only summary, with everything else behind "Details" ----
  /** The word for how per-span values were combined, from the run's settings. */
  const CW = (S) => ((S || (state.run && state.run.settings) || state.settings || {}).combine === 'median' ? 'median' : 'mean');
  // ---- main view: one value per formulation (C′) ----
  function summaryCard(run) {
    const cw = CW(run.settings), rows = run.results.map((r, k) => {
      const x = run.desc[k].cAvg, ok = x && Number.isFinite(x.v), cr = run.desc[k].costRatio;
      return `<tr><td class="l">${esc(r.name)}</td><td>${ok ? `${fx(x.from, 4)} → ${fx(x.to, 4)} % <span class="note">(step ${run.settings.dQ})</span>` : '–'}</td>
        <td>${ok ? `${fx(x.v, 3)} <span class="note">(${fx(x.lo, 3)} to ${fx(x.hi, 3)})</span>` : `–<div class="note">${(run.desc[k].tx && run.desc[k].tx.levels.length) || r.table.some((t) => t.shown) ? 'fewer than two supported levels, or too few smoothing spans contribute' : 'no supported levels'}</div>`}</td>
        <td>${cr && Number.isFinite(cr.v) ? `${fx(cr.v, 3)} <span class="note">(${fx(cr.lo, 3)} to ${fx(cr.hi, 3)})</span><div class="note">${fx(cr.from, 4)} → ${fx(cr.to, 4)} %</div>` : '–'}</td></tr>`;
    }).join('');
    const tr = run.ids.map((id, k) => [run.results[k].name, mtcCfg(id)]).filter(([, c]) => c.tmax);
    return `<div class="card"><h3 style="margin-top:0">Results</h3><div class="tablewrap"><table class="data res"><thead><tr><th class="l">Formulation</th><th title="First and last level midpoints the data support, in % released">Levels</th><th title="Average cost between the first and last level: the time taken divided by the % released">C′ <span class="note">(min per %)</span></th><th title="Cost at the last level ÷ cost at the first level, over the levels every selected formulation reaches (shown under each value)">Cost ratio</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="note">C′ = average cost between the first and last level = (time at the end of the last level − time at the start of the first level) / (% released between them), per smoothing span, combined by the ${cw}. Range: min to max across spans, a smoothing-sensitivity range and not a confidence interval. Cost ratio = cost at the last level ÷ cost at the first level, over the levels every selected formulation reaches (shown under each value), per span, combined the same way. Compare C′ between formulations only over the same levels.${tr.length ? ` Truncated: ${tr.map(([n, c]) => `${esc(n)} at ${c.tmax} min`).join(', ')}.` : ''}</div></div>`;
  }
  function detailsCard(run) {
    const cw = CW(run.settings), f3 = (x, d) => (Number.isFinite(x) ? fx(x, d || 3) : '–');
    const showR = !!state.costOpt.descRanges;
    const cell = (x, d, lv) => (x && Number.isFinite(x.v) ? `${f3(x.v, d)}${showR ? `<div class="note">${f3(x.lo, d)} to ${f3(x.hi, d)}${lv ? ` · ${f3(x.from)}–${f3(x.to)}%` : ''}</div>` : ''}` : '–');
    const first = run.desc[0] && run.desc[0].tx ? run.desc[0].tx.levels.filter((l) => l.label !== 'last') : [];
    const head = ['Formulation', ...first.map((l) => `Cost at ${f3(l.Q)}%`), 'Cost at end', 'C′_common', 'C′'];
    const hints = { 'C′_common': 'Average cost over the range every formulation reaches (min per %)', 'C′': 'Average cost over the whole range this formulation reaches (min per %)', 'Cost at end': 'Cost at the last level the data support' };
    const anchor = (dd, lb) => { const L = dd.tx ? dd.tx.levels : [], l = lb === 'last' ? (L.find((q) => q.label === 'last') || L.find((q) => q.isLast)) : L.find((q) => q.label === lb); return l && l.reached ? `${f3(l.c)}${lb === 'last' ? `<div class="note">at ${f3(l.Q)}%</div>` : ''}${showR ? `<div class="note">${f3(l.lo)} to ${f3(l.hi)}</div>` : ''}` : '–'; };
    const rows = run.results.map((r, k) => { const dd = run.desc[k];
      return `<tr><td class="l">${esc(r.name)}</td>${first.map((l) => `<td>${anchor(dd, l.label)}</td>`).join('')}<td>${anchor(dd, 'last')}</td><td>${cell(dd.cAvgCommon, 3, true)}</td><td>${cell(dd.cAvg, 3, true)}</td></tr>`; }).join('');
    const win = run.desc.find((d) => d.cAvgCommon), lastQ = run.results.map((r, k) => { const L = run.desc[k].tx ? run.desc[k].tx.levels : [], l = L.find((q) => q.label === 'last') || L.find((q) => q.isLast); return l && l.reached ? `${esc(r.name)} ${f3(l.Q)}%` : null; }).filter(Boolean);
    return `<details class="card" id="detailsTile" ${state.costOpt.detailsOpen ? 'open' : ''}><summary><b>Details</b>: costs at 10, 50 and 90 %, averages, changes, cost at each time, level tables</summary>
      <h3>Descriptors</h3>
      <label class="check"><input type="checkbox" id="descRanges" ${showR ? 'checked' : ''}> Show ranges and levels in the cells</label>
      <div class="tablewrap"><table class="data res"><thead><tr>${head.map((h, i) => `<th class="${i === 0 ? 'l' : ''}" ${hints[h] ? `title="${hints[h]}"` : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      <div class="note">Costs are in min per % released. C′_common is the average cost over ${win ? `${f3(win.cAvgCommon.from)}–${f3(win.cAvgCommon.to)}%` : '–'}, the levels every formulation reaches; C′ is the average over each formulation’s own levels (main table). Cost at end is at the last level the data support${lastQ.length ? `: ${lastQ.join('; ')}` : ''}. “–” means the data do not reach that amount released; nothing is extrapolated.</div>
      <div class="note">Values are the ${cw} over the smoothing spans. Ranges show sensitivity to smoothing only, not a confidence interval. An average does not show the shape of the cost curve: read C′ beside the costs at 10, 50 and 90 % and the cost curves.</div>
      <dl class="gloss"><dt>Cost</dt><dd>Minutes needed to release one more 1% of the dose, read at a given amount released (min per %).</dd>
      <dt>C(10), C(50), C(90)</dt><dd>The cost at 10, 50 and 90% released. “–” where the data do not reach that amount.</dd>
      <dt>Cost at end</dt><dd>The cost at the last level the data support, with the level.</dd>
      <dt>C′ (C prime)</dt><dd>Average cost between the first and last level this formulation reaches: the time taken divided by the % released (min per %). It depends on release speed and on the levels, and it does not show the shape, so read it beside the anchor costs and compare it between formulations only over the same levels.</dd>
      <dt>Cost ratio</dt><dd>Cost at the last level ÷ cost at the first level, over the levels every selected formulation reaches. 1 means the cost does not change over those levels; the levels are shown under each value.</dd>
      <dt>C′_common</dt><dd>The same average over the levels every selected formulation reaches.</dd>
      <dt>Range across spans</dt><dd>Smallest and largest value over the smoothing spans ${f3(run.settings.spanLo, 2)}–${f3(run.settings.spanHi, 2)}.</dd>
      <dt>Level</dt><dd>An amount released, in % of the dose, spaced ${run.settings.dQ}% apart from ${run.settings.qStart}%. A level counts as reached when at least ${Math.round(run.settings.reachMin * 100)}% of spans reach it.</dd></dl>
      ${changesCard(run)}${timeCostCard(run)}
      <h3>Level-by-level tables and diagnostics</h3>${run.results.map((r) => detailTable(r, run)).join('')}</details>`;
  }
  function changesCard(run) {
    const blocks = run.results.map((r, k) => {
      const tx = run.desc[k].tx; if (!tx || !tx.changes.length) return '';
      const fmt = (o, d) => (Number.isFinite(o.lo) ? `${fx(o.median, d)} (${fx(o.lo, d)}–${fx(o.hi, d)})` : '–');
            const rows = tx.changes.map((c) => (c.ok
        ? `<tr><td class="l">${c.from} → ${c.to}</td><td>${fmt(c.ratio, 3)}</td><td>${fmt(c.diff, 3)}</td></tr>`
        : `<tr><td class="l">${c.from} → ${c.to}</td><td colspan="2" class="note">${esc(c.reason)}</td></tr>`)).join('');
      return `<h4 style="margin:10px 0 4px">${esc(r.name)}</h4><div class="tablewrap"><table class="data"><thead><tr><th class="l">Change in cost</th><th>Ratio, ${CW(run.settings)} (range)</th><th>Difference (min/%), ${CW(run.settings)} (range)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }).join('');
    if (!blocks) return '';
    return `<div class="card"><h3 style="margin-top:0">Change in cost between anchors</h3>${blocks}
      <div class="note">${run.settings.source === 'raw' ? '' : 'Computed for each smoothing span, then summarised as the mean and the range across spans, as in the manuscript. '}${UNC}</div></div>`;
  }

  // MTC view
  function viewCost(c) {
    UNC = state.run && state.run.settings && state.run.settings.source === 'raw' ? UNC_R : UNC_S;
    const chk = checkCard('mtc'); const run = state.run;
    if (chk && (!run || stale(run))) { c.innerHTML = chk; bindCheck(c); return; }
    if (!run) {
      c.innerHTML = mtcTable() + `<div class="card cta"><h2>Marginal time-cost</h2><p class="note" style="max-width:420px;margin:0 auto 12px">Shows how many minutes each additional 1% of release takes. The curve is the mean over LOWESS spans 0.4–0.9, with the range across spans as the band.</p><button class="primary" id="calc">Calculate</button>${state.runError ? `<div class="errbox" style="text-align:left">${state.runError}</div>` : ''}</div>`;
      bindMtcTable(c); $('#calc').onclick = calculate; return;
    }
    const f = mtcFigure(run), d = run.desc, sh = run.results.length > 1 ? shapeFigure(run) : null;
    c.innerHTML = (stale(run) ? staleBar('result', 'recalc') : '') + (state.runError ? `<div class="errbox">${state.runError}</div>` : '') + mtcTable() + costOptBar() + box(f, 'cost')
      + summaryCard(run)
      + run.results.map((r) => (r.warnings.length ? `<div class="warnbox"><b>${esc(r.name)}</b><ul>${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : '')).join('')
      + detailsCard(run)
      + (sh ? box(sh, 'shape') : '');
    const dr = $('#descRanges'); if (dr) dr.onchange = () => { state.costOpt.descRanges = dr.checked; state.costOpt.detailsOpen = true; renderView(); };
    const tile = $('#detailsTile'); if (tile) tile.addEventListener('toggle', () => { state.costOpt.detailsOpen = tile.open; });
    c.querySelectorAll('[data-copt]').forEach((el) => { el.onchange = () => { const k = el.dataset.copt; state.costOpt[k] = k === 'pts' ? el.value : el.value === 'true'; renderView(); }; });
    bindMtcTable(c); const rc = $('#recalc'); if (rc) rc.onclick = calculate;
  }
  function timeCostCard(run) {
    const blocks = run.results.map((r) => `<h4 style="margin:10px 0 4px">${esc(r.name)}</h4><div class="tablewrap"><table class="data"><thead><tr><th>Time (min)</th><th>Released at t (%)</th><th>Cost c(t), ${CW(run.settings)} (min/%)</th><th>${run.settings.source === 'raw' ? 'Interval from (min)' : 'Range across spans'}</th><th class="l">note</th></tr></thead><tbody>
      ${r.byTime.map((x) => `<tr class="${x.shown ? '' : 'dim'}"><td>${fx(x.t, 4)}</td><td>${fx(x.q, 3)}</td><td>${fx(x.c, 3)}</td><td>${run.settings.source === 'raw' ? fx(x.from, 4) : Number.isFinite(x.c_lo) ? `${fx(x.c_lo, 3)}–${fx(x.c_hi, 3)}` : '–'}</td><td class="l">${x.shown ? '' : 'not reached by enough spans'}</td></tr>`).join('')}</tbody></table></div>`).join('');
    return `<h3>Cost at each sampling time</h3>${blocks}<div class="note">${run.settings.source === 'raw' ? 'Each row is the interval ending at that sampling time: Δt/ΔQ between the previous and this measured point.' : 'For each span, the smoothed (isotonic) amount released at every sampling time is taken, and the cost at time t is Δt/ΔQ between the neighbouring sampling times (one-sided at the last point). No dQ grid is involved. Where the smoothed curve is flat the cost is undefined. The table gives the mean over spans and the range across spans.'} ${UNC}</div></div>`;
  }
  function detailTable(r, run) {
    return `<h3>${esc(r.name)}</h3><div class="tablewrap"><table class="data"><thead><tr><th>Level (%)</th><th>Q_mid (%)</th><th>c, ${CW(run.settings)} (min/%)</th><th>c_lo</th><th>c_hi</th><th>reach</th><th class="l">note</th></tr></thead><tbody>
      ${r.table.map((t) => `<tr class="${t.shown ? '' : 'dim'}"><td>${t.level}</td><td>${t.q_mid}</td><td>${fx(t.c, 4)}</td><td>${fx(t.c_lo, 4)}</td><td>${fx(t.c_hi, 4)}</td><td>${fx(t.reach, 3)}</td><td class="l">${t.plateau_flag ? 'near plateau' : ''}${t.shown ? '' : ' hidden: reach < ' + run.settings.reachMin}</td></tr>`).join('')}</tbody></table></div>
      ${r.raw ? '<div class="row"><span class="tag">observed data, no smoothing</span></div>' : ''}${r.raw ? '' : `<div class="row"><span class="tag">LOWESS → isotonic regression → monotone cubic</span><span class="tag">${r.nSpans} spans, ${fx(run.settings.spanLo, 2)}–${fx(run.settings.spanHi, 2)}</span></div>`}<div class="note">c is the mean over spans; c_lo and c_hi are the smallest and largest cost across spans. “reach” is the fraction of spans whose curve reaches the level.</div>`;
  }

  // Model fits view
  function viewModels(c) {
    const gs = dataGroups();
    if (!gs.length) { c.innerHTML = '<div class="empty"><b>No data yet.</b><br>Enter time and release (%) in the sheet first.</div>'; return; }
    const sel = fitSetGroups(), K = state.kin;
    const anySd = sel.some((x) => x.pts.some((p) => p.sd > 0));
    const have = sel.filter((x) => state.fits[x.g.id]);
    const anyStale = have.some((x) => stale(state.fits[x.g.id]));
    const activeModels = Object.keys(state.info.models).filter((k) => K.models[k]).concat(K.custom.on ? ['custom'] : []);
    const cnames = customNames(K.custom.expr);
    const prow = (id) => {
      const names = id === 'custom' ? cnames : state.info.params[id] || [];
      return names.map((n, i) => { const o = (K.overrides[id] || {})[n] || {}; const cell = (k, ph) => `<input class="pin" data-ov="${id}|${n}|${k}" value="${esc(o[k] ?? '')}" placeholder="${ph}">`;
        return `<tr><td class="l">${i === 0 ? esc(id === 'custom' ? 'Custom' : state.info.models[id]) : ''}</td><td class="l">${esc(n)}</td><td>${cell('start', 'auto')}</td><td>${cell('lo', 'auto')}</td><td>${cell('hi', 'auto')}</td><td>${cell('fixed', 'free')}</td></tr>`; }).join('');
    };
    const fitRows = gs.map((q) => {
      const pts = q.pts.filter((p) => p.t > 0), last = pts[pts.length - 1], fr = state.fits[q.g.id], on = state.fitSet.includes(q.g.id);
      return `<tr class="${on ? '' : 'dim'}"><td><input type="checkbox" data-fset="${q.g.id}" ${on ? 'checked' : ''}></td><td class="l"><i class="dot" style="background:${colorOf(q.g.id)}"></i>${esc(q.g.name)}</td><td>${pts.length}</td><td>${last ? fx(last.m, 3) + '%' : '–'}</td><td>${q.pts.some((p) => p.sd > 0) ? 'yes' : 'no'}</td><td>${fr ? (stale(fr) ? '<span class="tag warn">out of date</span>' : '<span class="tag">fitted</span>') : '<span class="note">not fitted</span>'}</td></tr>`;
    }).join('');
    c.innerHTML = `<div class="card"><h3 style="margin-top:0">Curves to fit</h3><div class="tablewrap"><table class="data"><thead><tr><th><input type="checkbox" id="fitAll" ${gs.every((q) => state.fitSet.includes(q.g.id)) ? 'checked' : ''} title="Select all"></th><th class="l">Curve</th><th>Points</th><th>Release at last point</th><th>SD entered</th><th>Status</th></tr></thead><tbody>${fitRows}</tbody></table></div>
      <div class="row" style="align-items:center;margin-top:6px"><button class="primary" id="fit">${have.length ? 'Refit' : 'Fit models'}</button><span class="note" style="margin:0">Every ticked curve is fitted with every ticked model below.</span></div></div>
      <details ${have.length ? '' : 'open'}><summary>Models and options</summary>
      <div style="columns:2;margin-top:6px">${Object.entries(state.info.models).map(([id, nm]) => `<div class="mrow"><label class="check"><input type="checkbox" data-model="${id}" ${K.models[id] ? 'checked' : ''}> ${esc(nm)}</label><span class="lim">≤ <input class="pin" data-limit="${id}" value="${esc(K.range.limits[id] ?? '')}" placeholder="all"> %</span></div>`).join('')}
        <div class="mrow"><label class="check"><input type="checkbox" id="cOn" ${K.custom.on ? 'checked' : ''}> Custom model</label><span class="lim">≤ <input class="pin" data-limit="custom" value="${esc(K.range.limits.custom ?? '')}" placeholder="all"> %</span></div></div>
      <div class="note">“≤ %” limits that model to the points up to that release (the first point above it, and all later ones, are left out). Models with different limits are fitted to different points, so they are not ranked against each other. Higuchi and Korsmeyer–Peppas are set to 60% by default; clear the box to use more data.</div>
      <hr>${rangeRow('fit', 'Applies to every model without its own limit.')}
      ${K.custom.on ? `<div class="row"><label>y = <input id="cExpr" style="width:340px" value="${esc(K.custom.expr)}" placeholder="Qmax*(1-exp(-k*(t-Tl)))"></label></div><div class="note">Variable <b>t</b>; every other name is a parameter to fit. Operators + − * / ^ ( ), functions ${['exp', 'log', 'sqrt', 'pow', 'abs', 'tanh', 'min', 'max'].join(', ')}, constants pi, e.${cnames.length ? ` Parameters: ${cnames.map(esc).join(', ')}.` : ''}</div>` : ''}
      <hr><div class="row"><label>Weights <select id="wMode"><option value="none" ${K.weightMode === 'none' ? 'selected' : ''}>None</option><option value="sd" ${K.weightMode === 'sd' ? 'selected' : ''} ${anySd ? '' : 'disabled'}>By SD (1/SD)${anySd ? '' : ' - enter SDs first'}</option><option value="relative" ${K.weightMode === 'relative' ? 'selected' : ''}>Relative (1/y)</option></select></label>
        <label>Band <select id="bMode"><option value="conf" ${K.band === 'conf' ? 'selected' : ''}>95% confidence</option><option value="pred" ${K.band === 'pred' ? 'selected' : ''}>95% prediction</option><option value="none" ${K.band === 'none' ? 'selected' : ''}>None</option></select></label>
        <label>Max iterations <input id="mIter" type="number" min="20" step="20" style="width:72px" value="${K.maxIter}"></label></div>
      <label class="check"><input type="checkbox" data-kopt="lag" ${K.lag ? 'checked' : ''}> Include lag time</label>
      <label class="check"><input type="checkbox" data-kopt="fixQmax" ${K.fixQmax ? 'checked' : ''}> Fix Qmax = 100 (first-order, Weibull)</label>
      <details style="margin-top:6px"><summary>Parameters: start values, bounds, fixed values</summary><div class="note">Blank = automatic (24 starting points inside built-in ranges). Fixed removes the parameter from the fit. Bounds can make errors less stable; refit without them once a minimum is found.</div>
      <div class="tablewrap"><table class="data"><thead><tr><th class="l">Model</th><th class="l">Parameter</th><th>Start</th><th>Lower</th><th>Upper</th><th>Fixed at</th></tr></thead><tbody>${activeModels.map(prow).join('')}</tbody></table></div></details></details>
      ${sel.flatMap((x) => x.errors.map((m) => `<div class="errbox">${esc(x.g.name)}: ${esc(m)}</div>`)).join('')}
      ${have.length ? (anyStale ? staleBar('fit', 'refit') : '') + `<div class="seg" id="fview">${[['fits', 'Fits'], ['resid', 'Residuals'], ['cost', 'Cost implied']].map(([k, l]) => `<button data-fv="${k}" class="${K.view === k ? 'active' : ''}">${l}</button>`).join('')}</div>` + (K.view === 'cost' ? ((!state.run || stale(state.run)) ? `<div class="stale">The model-free cost points (from the Cost tab) are not shown because they have not been calculated for the current data and settings. <button class="primary" id="calcPts">Calculate cost points</button></div>` : '') + costOptBar() : '') + fitGrid(K.view) + gofTable(have) + fitsByModel(have) + fitsRanking(have)
        : '<p class="note">Tick the formulations and models, then press <b>Fit models</b>. Each model gets its own panel; all ticked formulations are drawn together in it. The mean profile is fitted (t = 0 excluded).</p>'}`;
    $('#fit').onclick = fitModels; const rf = $('#refit'); if (rf) rf.onclick = fitModels;
    const fa = $('#fitAll'); if (fa) fa.onchange = () => { state.fitSet = fa.checked ? gs.map((q) => q.g.id) : []; renderView(); };
    c.querySelectorAll('[data-fset]').forEach((i) => { i.onchange = () => { state.fitSet = [...c.querySelectorAll('[data-fset]')].filter((q) => q.checked).map((q) => q.dataset.fset); renderView(); }; });
    c.querySelectorAll('[data-model]').forEach((i) => { i.onchange = () => { state.kin.models[i.dataset.model] = i.checked; renderView(); }; });
    c.querySelectorAll('[data-kopt]').forEach((i) => { i.onchange = () => { state.kin[i.dataset.kopt] = i.checked; }; });
    bindRange(c);
    c.querySelectorAll('[data-limit]').forEach((i) => { i.onchange = () => { state.kin.range.limits[i.dataset.limit] = i.value.trim(); state.ver++; renderView(); }; });
    c.querySelectorAll('[data-copt]').forEach((el) => { el.onchange = () => { const k = el.dataset.copt; state.costOpt[k] = k === 'pts' ? el.value : el.value === 'true'; renderView(); }; });
    const cp = $('#calcPts'); if (cp) cp.onclick = () => calculate(true);
    const gs2 = $('#gofMetric'); if (gs2) gs2.onchange = () => { state.kin.gof = gs2.value; renderView(); };
    c.querySelectorAll('[data-fv]').forEach((b) => { b.onclick = () => { state.kin.view = b.dataset.fv; renderView(); }; });
    $('#wMode').onchange = (e) => { state.kin.weightMode = e.target.value; }; $('#bMode').onchange = (e) => { state.kin.band = e.target.value; renderView(); };
    $('#mIter').onchange = (e) => { state.kin.maxIter = Math.max(20, +e.target.value || 200); };
    $('#cOn').onchange = (e) => { state.kin.custom.on = e.target.checked; renderView(); };
    const ce = $('#cExpr'); if (ce) ce.onchange = () => { state.kin.custom.expr = ce.value; renderView(); };
    c.querySelectorAll('[data-ov]').forEach((i) => { i.onchange = () => { const [m, n, k] = i.dataset.ov.split('|'); const o = ((state.kin.overrides[m] = state.kin.overrides[m] || {})[n] = state.kin.overrides[m][n] || {}); o[k] = i.value.trim(); };
    });
  }
  const CUSTOM_RESERVED = ['t', 'pi', 'e', 'exp', 'log', 'ln', 'sqrt', 'pow', 'abs', 'sin', 'cos', 'tan', 'tanh', 'min', 'max', 'erf', 'floor'];
  function customNames(expr) { const out = []; String(expr || '').replace(/[A-Za-z_]\w*/g, (w, i, str) => { if (!CUSTOM_RESERVED.includes(w) && !out.includes(w) && !/^\d/.test(w)) out.push(w); return w; }); return out; }
  /** One table per model; one row per release curve (formulation). */
  function fitsByModel(have) {
    const order = Object.keys(state.info.models).concat('custom');
    const ids = [...new Set(have.flatMap((x) => state.fits[x.g.id].result.fits.map((f) => f.id)))].sort((p, q) => order.indexOf(p) - order.indexOf(q));
    const cutTxt = (f) => (f.cut ? (f.cut.mode === 'q' ? `≤ ${f.cut.value}%` : `≤ ${f.cut.value} min`) : 'all');
    return ids.map((id) => {
      const rows = have.map((x) => ({ x, f: state.fits[x.g.id].result.fits.find((q) => q.id === id) })).filter((r) => r.f);
      const okRows = rows.filter((r) => r.f.ok), name = (rows[0].f.name);
      const pn = []; okRows.forEach((r) => Object.keys(r.f.params).forEach((n) => { if (!pn.includes(n)) pn.push(n); }));
      const pc = (f, n) => { const v = f.params[n]; return v ? `${fx(v.value, 4)}${v.fixed ? ' (fixed)' : Number.isFinite(v.se) ? ` ± ${fx(v.se, 2)}` : ''}` : '–'; };
      const body = okRows.map(({ x, f }) => `<tr><td class="l"><i class="dot" style="background:${colorOf(x.g.id)}"></i>${esc(x.g.name)}</td><td>${f.N}</td><td>${cutTxt(f)}</td>${pn.map((n) => `<td>${pc(f, n)}</td>`).join('')}<td>${fx(f.sse, 4)}</td><td>${fx(f.rmse, 4)}</td><td>${fx(f.mae, 4)}</td><td>${fx(f.r2, 5)}</td><td>${fx(f.r2adj, 5)}</td><td>${fx(f.aic, 4)}</td><td>${fx(f.aicc, 4)}</td><td>${fx(f.bic, 4)}</td><td>${fx(f.msc, 3)}</td><td>${fx(f.dw, 3)}</td></tr>`).join('');
      const stat = okRows.map(({ x, f }) => Object.entries(f.params).map(([n, v], i) => `<tr><td class="l">${i === 0 ? esc(x.g.name) : ''}</td><td class="l">${esc(n)}</td><td>${fx(v.value, 5)}</td><td>${v.fixed ? 'fixed' : fx(v.se, 3)}</td><td>${fx(v.t, 3)}</td><td>${fx(v.p, 3)}</td><td>${v.fixed ? '–' : `${fx(v.lo95, 4)} – ${fx(v.hi95, 4)}`}</td></tr>`).join('')).join('');
      const msgs = rows.flatMap(({ x, f }) => f.warnings.map((w) => `<li><b>${esc(x.g.name)}</b>: ${esc(w)}</li>`));
      return `<div class="card"><h3 style="margin-top:0">${esc(name)}</h3>
        ${okRows.length ? `<div class="tablewrap"><table class="data"><thead><tr><th class="l">Curve</th><th>N</th><th>Range</th>${pn.map((n) => `<th>${esc(n)} (± SE)</th>`).join('')}<th>SSE</th><th>RMSE</th><th>MAE</th><th>R²</th><th>R²adj</th><th>AIC</th><th>AICc</th><th>BIC</th><th>MSC</th><th>DW</th></tr></thead><tbody>${body}</tbody></table></div>` : '<div class="note">No curve could be fitted with this model.</div>'}
        ${msgs.length ? `<ul class="note" style="margin:6px 0">${msgs.join('')}</ul>` : ''}
        ${okRows.length ? `<details><summary>Parameter statistics: SE, t, p, 95% CI</summary><div class="tablewrap"><table class="data"><thead><tr><th class="l">Curve</th><th class="l">Parameter</th><th>Value</th><th>SE</th><th>t</th><th>p</th><th>95% CI</th></tr></thead><tbody>${stat}</tbody></table></div><div class="note">From the Jacobian at the optimum with n − p degrees of freedom; rough with few time points.</div></details>` : ''}</div>`;
    }).join('');
  }
  const GOF = [['r2', 'R²', 1, 4], ['r2adj', 'Adjusted R²', 1, 4], ['rmse', 'RMSE (pp)', -1, 4], ['mae', 'MAE (pp)', -1, 4], ['sse', 'SSE', -1, 4], ['aic', 'AIC', -1, 3], ['aicc', 'AICc', -1, 3], ['bic', 'BIC', -1, 3], ['msc', 'Model selection criterion (MSC)', 1, 3]];
  /** Goodness of fit across models: one row per formulation, one column per model; the best model in each row is marked. */
  function gofMatrix(have, key) {
    const order = Object.keys(state.info.models).concat('custom');
    const ids = [...new Set(have.flatMap((x) => state.fits[x.g.id].result.fits.filter((f) => f.ok).map((f) => f.id)))].sort((p, q) => order.indexOf(p) - order.indexOf(q));
    const names = {}; have.forEach((x) => state.fits[x.g.id].result.fits.forEach((f) => { names[f.id] = f.name; }));
    const rows = have.map((x) => ({ x, byId: Object.fromEntries(state.fits[x.g.id].result.fits.filter((f) => f.ok).map((f) => [f.id, f])) }));
    return { ids, names, rows };
  }
  function gofTable(have) {
    if (!have.length) return '';
    const key = state.kin.gof || 'r2', meta = GOF.find((g) => g[0] === key) || GOF[0], { ids, names, rows } = gofMatrix(have, key);
    if (!ids.length) return '';
    const cutTxt = (f) => (f && f.cut ? (f.cut.mode === 'q' ? ` ≤${f.cut.value}%` : ` ≤${f.cut.value} min`) : '');
    const body = rows.map(({ x, byId }) => {
      const vals = ids.map((id) => (byId[id] && Number.isFinite(byId[id][key]) ? byId[id][key] : NaN)), fin = vals.filter(Number.isFinite);
      const best = fin.length ? (meta[2] > 0 ? Math.max(...fin) : Math.min(...fin)) : NaN;
      return `<tr><td class="l"><i class="dot" style="background:${colorOf(x.g.id)}"></i>${esc(x.g.name)}</td>${ids.map((id, k) => { const f = byId[id]; if (!f) return '<td class="note">–</td>'; const v = vals[k]; return `<td${v === best && fin.length > 1 ? ' style="font-weight:700;background:rgba(40,160,110,.16)"' : ''}>${fx(v, meta[3])}${f.cut ? `<div class="note">${cutTxt(f).trim()}</div>` : ''}</td>`; }).join('')}</tr>`;
    }).join('');
    const sel = `<select id="gofMetric">${GOF.map(([k, l]) => `<option value="${k}"${k === key ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    return `<div class="card"><h3 style="margin-top:0">Goodness of fit across models</h3><div class="row" style="align-items:center;margin-bottom:6px"><label>Measure ${sel}</label></div>
      <div class="tablewrap"><table class="data"><thead><tr><th class="l">Formulation</th>${ids.map((id) => `<th>${esc(names[id])}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
      <div class="note">${meta[2] > 0 ? 'Higher is better' : 'Lower is better'}; the best model in each row is highlighted. Models limited to different points (small grey note) were fitted to different data, so their values are not directly comparable${key === 'aic' || key === 'aicc' || key === 'bic' || key === 'sse' ? '; for this measure that matters most' : ''}. “–” means the model could not be fitted.</div></div>`;
  }
  /** Ranking of models within each curve (models fitted to the same points only). */
  function fitsRanking(have) {
    return have.map((x) => {
      const fr = state.fits[x.g.id], fits = fr.result.fits, ok = fits.filter((f) => f.ok), ranked = fr.result.ranked.map((id) => fits.find((f) => f.id === id)), rest = ok.filter((f) => !ranked.includes(f));
      const row = (f, k) => `<tr><td>${k}</td><td class="l">${esc(f.name)}</td><td>${f.N}</td><td>${fx(f.r2, 4)}</td><td>${fx(f.aicc, 4)}</td><td>${fx(f.dAICc, 3)}</td><td>${fx(f.weight, 3)}</td></tr>`;
      const head = '<thead><tr><th>Rank</th><th class="l">Model</th><th>N</th><th>R²</th><th>AICc</th><th>ΔAICc</th><th>weight</th></tr></thead>';
      return `<div class="card"><h3 style="margin-top:0"><i class="dot" style="background:${colorOf(x.g.id)}"></i> ${esc(x.g.name)}: ranking by AICc</h3><div class="tablewrap"><table class="data">${head}<tbody>${ranked.map((f, i) => row(f, i + 1)).join('')}</tbody></table></div>
        ${rest.length ? `<div class="note">Not ranked (fitted to different points, or too many parameters for N):</div><div class="tablewrap"><table class="data">${head}<tbody>${rest.map((f) => row(f, '–')).join('')}</tbody></table></div>` : ''}
        <div class="note">${fr.result.notes.map(esc).join(' ')}</div></div>`;
    }).join('');
  }

  // ---- actions ----------------------------------------------------------------------------------
  window.api.onProgress(({ frac, msg }) => { $('#progress').hidden = false; $('#progressBar').style.width = `${Math.round(frac * 100)}%`; $('#progressMsg').textContent = msg || ''; });
  async function calculate(stay) {
    if (state.busy) return; const chk = checkCard('mtc'); if (chk) { state.view = 'cost'; renderView(); return; }
    if (!toProfiles(false).length) { setStatus('Tick at least one curve to transform.'); return; }
    state.busy = true; state.runError = null; setStatus('Calculating…');
    try {
      const out = await window.api.runMtc({ profiles: toProfiles(false), settings: state.settings });
      if (out.problems) { state.runError = `<ul>${out.problems.map((p) => `<li>${p.errors.map(esc).join(' ')}</li>`).join('')}</ul>`; setStatus('Could not calculate.'); }
      else { out.ver = state.ver; state.run = out; setStatus(`Done: ${out.results.length} formulation${out.results.length > 1 ? 's' : ''}.`); }
    } catch (e) { state.runError = esc(e.message); setStatus('Error'); } finally { state.busy = false; $('#progress').hidden = true; setTimeout(() => { $('#progress').hidden = true; }, 400); setView(stay === true ? 'models' : 'cost'); }
  }
  async function fitModels() {
    if (state.busy) return; const sel = fitSetGroups(); if (!sel.length) { setStatus('Tick at least one formulation.'); return; }
    const K = state.kin, models = Object.keys(K.models).filter((k) => K.models[k]);
    if (!models.length && !K.custom.on) { setStatus('Choose at least one model.'); return; }
    const num = (v) => { const x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) && String(v).trim() !== '' ? x : undefined; };
    const overrides = {};
    for (const [m, ps] of Object.entries(K.overrides)) for (const [n, o] of Object.entries(ps)) { const q = { start: num(o.start), lo: num(o.lo), hi: num(o.hi), fixed: num(o.fixed) }; if (Object.values(q).some((v) => v !== undefined)) ((overrides[m] = overrides[m] || {})[n] = q); }
    const custom = K.custom.on && K.custom.expr.trim() ? { expr: K.custom.expr, start: Object.fromEntries(Object.entries(overrides.custom || {}).filter(([, o]) => o.start !== undefined).map(([n, o]) => [n, o.start])) } : undefined;
    if (K.custom.on && !custom) { setStatus('Enter an expression for the custom model.'); return; }
    const gv = rangeVal(K.range.fit), cutG = K.range.fit.mode !== 'all' && gv ? { mode: K.range.fit.mode, value: gv } : null;
    const modelCut = {}; for (const [m, v] of Object.entries(K.range.limits)) { const x = rangeVal({ value: v }); if (x) modelCut[m] = { mode: 'q', value: x }; }
    const opt = { weightMode: K.weightMode, lag: K.lag, fixQmax: K.fixQmax, maxIter: K.maxIter, overrides, custom, cut: cutG, modelCut };
    state.busy = true; const msgs = [];
    try {
      for (const x of sel) {
        setStatus(`Fitting ${x.g.name}…`);
        const prof = toProfiles(true).find((p) => p.id === x.g.id); if (!prof) continue;
        const out = await window.api.runFit({ profile: prof, models, opt, settings: state.settings });
        if (out.problems) msgs.push(`${x.g.name}: ${out.problems.join(' ')}`); else { out.ver = state.ver; state.fits[x.g.id] = out; }
      }
      setStatus(msgs.length ? msgs.join(' ') : 'Fits done.');
    } catch (e) { setStatus('Error: ' + e.message); } finally { state.busy = false; setTimeout(() => { $('#progress').hidden = true; }, 400); renderView(); }
  }
  function setView(v) { state.view = v; document.querySelectorAll('#viewTabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === v)); renderView(); }

  // ---- edit tracking / undo ---------------------------------------------------------------------
  let timer = null;
  function onEdit(kind) { if (kind !== 'name' && kind !== 'n') state.ver++; clearTimeout(timer); timer = setTimeout(renderView, 140); }
  function onCommit() { const snap = JSON.stringify(state.model); if (snap === state.last) return; state.undo.push(state.last); if (state.undo.length > 80) state.undo.shift(); state.last = snap; state.redo = []; }
  function restore(snap) { state.model = JSON.parse(snap); state.last = snap; sheet.setModel(state.model); state.ver++; renderView(); }
  function undo() { if (!state.undo.length) return; state.redo.push(state.last); restore(state.undo.pop()); }
  function redo() { if (!state.redo.length) return; state.undo.push(state.last); restore(state.redo.pop()); }

  // ---- files ------------------------------------------------------------------------------------
  const nowFresh = (r) => (r && !stale(r) ? r : null);
  async function saveProject() {
    // Results are always saved. If the data or settings changed after they were calculated they are saved flagged as out of date, and show "Recalculate" when the project is opened.
    const staleFits = {}; for (const [k, v] of Object.entries(state.fits)) if (stale(v)) staleFits[k] = true;
    const data = { format: 'releaselab', version: 2, model: state.model, settings: state.settings, kin: state.kin, legendPos: state.legendPos, costOpt: state.costOpt, run: state.run, fits: state.fits, outOfDate: { run: !!(state.run && stale(state.run)), fits: staleFits } };
    const p = await window.api.saveProject({ data, path: state.path }); if (p) { state.path = p; setStatus(`Saved ${p}`); }
  }
  /** Saved project settings merged over the defaults, so projects from older versions load with every field present. */
  function mergeKin(saved) {
    const d = saved || {}, def = state.kin;
    const k = { ...def, ...d, custom: { on: false, expr: '', start: {}, ...(d.custom || {}) }, overrides: d.overrides || {} };
    k.range = { mtc: { mode: 'all', value: '' }, fit: { mode: 'all', value: '' }, ...(d.range || {}), limits: { higuchi: '60', kp: '60', ...((d.range || {}).limits || {}) }, mtcBy: (d.range || {}).mtcBy || {} };
    if (d.weighted && !d.weightMode) k.weightMode = 'sd';
    return k;
  }
  async function openProject(given) {
    const r = given && given.data ? given : await window.api.openProject(); if (!r) return; const d = r.data;
    if (d.format === 'releaselab') { state.model = d.model; S.fit(state.model); state.settings = { ...state.info.defaults, ...d.settings, source: 'smooth' }; state.kin = mergeKin(d.kin); state.fitSet = null; state.legendPos = d.legendPos || {}; state.costOpt = { pts: 'time', ylog: false, band: true, ...(d.costOpt || {}) }; state.run = d.run && d.run.results && d.run.results[0] && d.run.results[0].nSpans ? d.run : null; state.fits = d.fits || {}; }
    else if (d.format === 'ddsolver-mtc') { setStatus('This is an older project format. Use Import to load its data.'); return; }
    else { setStatus('Not a ReleaseLab project.'); return; }
    const od = (r.data && r.data.outOfDate) || { fits: {} };
    state.ver = 0; if (state.run) state.run.ver = od.run || !state.run.desc || !state.run.desc.every((x) => 'cAvg' in x && 'costRatio' in x) ? -1 : 0; if (state.run && state.run.desc && state.run.ver === -1) state.run.desc.forEach((x) => { ['dF_full', 'dF_common', 'TCS', 'TCR', 'TCR_full', 'T', 'label', 'rule'].forEach((k) => delete x[k]); x.cAvg = null; x.cAvgCommon = null; }); if (state.settings && Array.isArray(state.settings.txLevels) && state.settings.txLevels.join() === '10,50') state.settings.txLevels = [10, 50, 90]; Object.entries(state.fits).forEach(([k, f]) => { f.ver = od.fits && od.fits[k] ? -1 : 0; });
    state.path = r.path; state.undo = []; state.redo = []; state.last = JSON.stringify(state.model); sheet.setModel(state.model); setStatus(`Opened ${r.path}`); renderView();
  }
  async function importFile() {
    const r = await window.api.importFile(); if (!r) return;
    const sh = r.sheets.find((s) => s.rows.some((row) => row.some((x) => String(x) !== ''))); if (!sh) { setStatus('That file has no data.'); return; }
    if (state.model.groups.some((g) => g.release.some((x) => !blank(x))) && !window.confirm('Replace the data in the sheet with this file?')) return;
    state.run = null; state.fits = {}; sheet.loadRows(sh.rows); setStatus(`Imported ${r.file.split(/[\\/]/).pop()}`);
  }
  const toCsv = (rows) => rows.map((r) => r.map((v) => { const s = v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v)) ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
  function dataSheet() {
    const m = state.model, head = ['Time (min)']; m.groups.forEach((g) => head.push(`${g.name} release (%)`, `${g.name} SD`));
    const rows = [head, ['n (replicates)', ...m.groups.flatMap((g) => [g.nrep || '', ''])]];
    m.times.forEach((t, r) => { if (blank(t) && m.groups.every((g) => blank(g.release[r]) && blank(g.sd[r]))) return; rows.push([t, ...m.groups.flatMap((g) => [g.release[r], g.sd[r]])]); });
    return rows;
  }
  function resultSheets() {
    const sheets = { Data: dataSheet() }, run = nowFresh(state.run);
    if (run) {
      const Sx = run.settings;
      sheets.Settings = [['setting', 'value'], ...Object.entries({ method: Sx.source === 'raw' ? 'observed data only (no smoothing)' : 'LOWESS, isotonic regression, monotone cubic (manuscript); spans combined by the ' + CW(Sx), span_lo: Sx.spanLo, span_hi: Sx.spanHi, span_step: Sx.spanStep, dQ: Sx.dQ, qStart: Sx.qStart, reachMin: Sx.reachMin, txLevels: (Sx.txLevels || []).join(', '), robustIter: Sx.robustIter, combine: Sx.combine, software: run.software })];
      sheets.Descriptors = [['profile', 'window_lo', 'window_hi', 'own_lo', 'own_hi', 'C_prime', 'C_prime_lo', 'C_prime_hi', 'C_prime_common', 'C_prime_common_lo', 'C_prime_common_hi', 'cost_ratio', 'cost_ratio_lo', 'cost_ratio_hi', 'ratio_level_lo', 'ratio_level_hi', 'cost_first_level', 'curve_at_last_sampling_time']];
      run.results.forEach((r, i) => { const d = run.desc[i], g = (x, k) => (x ? x[k] : ''); sheets.Descriptors.push([r.name, g(d.cAvgCommon, 'from'), g(d.cAvgCommon, 'to'), g(d.cAvg, 'from'), g(d.cAvg, 'to'), g(d.cAvg, 'v'), g(d.cAvg, 'lo'), g(d.cAvg, 'hi'), g(d.cAvgCommon, 'v'), g(d.cAvgCommon, 'lo'), g(d.cAvgCommon, 'hi'), g(d.costRatio, 'v'), g(d.costRatio, 'lo'), g(d.costRatio, 'hi'), g(d.costRatio, 'from'), g(d.costRatio, 'to'), d.cost_first_level, d.ceiling]); });
      sheets.Anchors = [['formulation', 'anchor', 'Q', `cost_${CW(run.settings)}`, 'min_across_spans', 'max_across_spans', 'reach_fraction', 'reached', 'near_ceiling', 'last_supported']];
      sheets.Changes = [['formulation', 'from', 'to', 'ratio_point', `ratio_${CW(run.settings)}`, 'ratio_lo', 'ratio_hi', 'diff_point', `diff_${CW(run.settings)}`, 'diff_lo', 'diff_hi', 'note']];
      run.results.forEach((r, i) => { const tx = run.desc[i].tx; if (!tx) return;
        tx.levels.forEach((l) => sheets.Anchors.push([r.name, l.label, l.Q, l.c, l.lo, l.hi, l.reach, l.reached, l.nearCeiling, l.isLast]));
        tx.changes.forEach((c) => sheets.Changes.push(c.ok ? [r.name, c.from, c.to, c.ratio.point, c.ratio.median, c.ratio.lo, c.ratio.hi, c.diff.point, c.diff.median, c.diff.lo, c.diff.hi, 'mean and range across smoothing spans'] : [r.name, c.from, c.to, '', '', '', '', '', '', '', '', c.reason])); });
      run.results.forEach((r) => {
        sheets[`MTC ${r.name}`] = [['level', 'Q_mid', `c_${CW(run.settings)}`, 'c_lo', 'c_hi', 'reach', 'plateau_flag', 'shown'], ...r.table.map((t) => [t.level, t.q_mid, t.c, t.c_lo, t.c_hi, t.reach, t.plateau_flag, t.shown])];
        sheets[`Cost by time ${r.name}`] = [['t_min', 'Q_at_t', 'Q_lo', 'Q_hi', `cost_${CW(run.settings)}`, 'cost_min_across_spans', 'cost_max_across_spans', 'reach_fraction', 'shown'], ...r.byTime.map((x) => [x.t, x.q, x.q_lo, x.q_hi, x.c, x.c_lo, x.c_hi, x.reach, x.shown])];
        sheets[`Curve ${r.name}`] = [['t', 'smoothed (central span)'], ...Array.from(r.tg).map((t, k) => [t, r.f[k]])];
      });
      run.cmp.perProfile.forEach((p) => { sheets[`Shape ${p.name}`] = [['Q_mid', 'c_over_cref', 'lo', 'hi'], ...p.normalised.mid.map((q, k) => [q, p.normalised.c[k], p.normalised.lo[k], p.normalised.hi[k]])]; });
    }
    for (const [id, fr] of Object.entries(state.fits)) {
      const g = state.model.groups.find((x) => x.id === id); if (!g || stale(fr)) continue;
      sheets[`Fits ${g.name}`] = [['model', 'parameters', 'N', 'R2', 'R2adj', 'RMSE', 'AIC', 'AICc', 'dAICc', 'weight', 'MSC', 'DW', 'lag1_r', 'warnings'],
        ...fr.result.fits.filter((f) => f.ok).map((f) => [f.name, Object.entries(f.params).map(([n, v]) => `${n}=${v.value}`).join('; '), f.N, f.r2, f.r2adj, f.rmse, f.aic, f.aicc, f.dAICc, f.weight, f.msc, f.dw, f.lag1, f.warnings.join(' ')])];
    }
    { const have = fitSetGroups().filter((x) => state.fits[x.g.id] && !stale(state.fits[x.g.id]));
      if (have.length) GOF.forEach(([k, l]) => { const { ids, names, rows } = gofMatrix(have, k); sheets[`GoF ${k}`] = [['formulation', ...ids.map((id) => names[id])], ...rows.map(({ x, byId }) => [x.g.name, ...ids.map((id) => (byId[id] ? byId[id][k] : ''))])]; }); }
    return sheets;
  }
  function allFigures() {
    const out = []; const r = releaseFigure(1000); if (r) out.push(r);
    const run = nowFresh(state.run); if (run) { out.push(mtcFigure(run, 1000)); if (run.results.length > 1) out.push(shapeFigure(run, 1000)); }
    if (fitSetGroups().some((x) => state.fits[x.g.id] && !stale(state.fits[x.g.id]))) ['fits', 'resid', 'cost'].forEach((k) => fitModelIds().forEach((m) => { const f = fitPanel(m, k, 800); if (f) out.push(f); }));
    return out;
  }
  const MENU = [
    ['xlsx', 'Workbook (.xlsx): data and results'], ['csv', 'Tables as CSV files…'], ['figs', 'All figures (SVG + PNG, 300 dpi)…'], ['curves', 'Smoothed curves as CSV…'],
  ];
  function closeMenu() { $('#menu').hidden = true; ['btnExport', 'btnHelp', 'btnAbout'].forEach((id) => $('#' + id).setAttribute('aria-expanded', 'false')); }
  function toggleMenu() {
    const m = $('#menu'); if (!m.hidden) { closeMenu(); return; }
    m.style.left = 'auto'; m.style.right = '150px'; $('#btnExport').setAttribute('aria-expanded', 'true');
    m.innerHTML = MENU.map(([k, l]) => `<button data-x="${k}" ${k === 'curves' && !nowFresh(state.run) ? 'disabled' : ''}>${l}</button>`).join(''); m.hidden = false;
  }
  // ---- Help and About ----
  const HELP = [['start', 'Quick start'], ['cost', 'Reading the cost results (C′)'], ['keys', 'Keyboard shortcuts']];
  const ABOUT = [['about', 'About ReleaseLab'], ['license', 'License (Apache 2.0)'], ['notice', 'Third-party notices']];
  function dropdown(btn, kind, items) {
    const m = $('#menu'), open = !m.hidden && m.dataset.kind === kind;
    closeMenu(); if (open) return;
    m.dataset.kind = kind; m.innerHTML = items.map(([k, l]) => `<button role="menuitem" data-${kind}="${k}">${l}</button>`).join('');
    const r = btn.getBoundingClientRect(); m.style.left = 'auto'; m.style.right = Math.max(4, window.innerWidth - r.right) + 'px'; m.style.top = r.bottom + 2 + 'px';
    m.hidden = false; btn.setAttribute('aria-expanded', 'true'); const f = m.querySelector('button'); if (f) f.focus();
  }
  function showDoc(title, html) { $('#dlgTitle').textContent = title; $('#dlgBody').innerHTML = html; $('#dlg').hidden = false; $('#dlgClose').focus(); }
  async function openDoc(k) {
    const v = state.info ? state.info.version : '';
    if (k === 'about') return showDoc('About ReleaseLab', `<p><b>ReleaseLab ${esc(v)}</b></p><p>Analysis of drug-release (dissolution) profiles: model-free marginal time-cost (MTC) next to kinetic model fitting, in a spreadsheet-style workspace.</p><p>Author: Jehad Nasereddin, Faculty of Pharmacy, Middle East University, Amman.</p><p>Licensed under the Apache License, Version 2.0. Provided “as is”, without warranty. Results are advisory and should be checked against the underlying data.</p>`);
    if (k === 'license') { const t = await window.api.doc('LICENSE'); return showDoc('License: Apache 2.0', `<pre>${esc(t || 'License text not found. See http://www.apache.org/licenses/LICENSE-2.0')}</pre>`); }
    if (k === 'notice') { const t = await window.api.doc('NOTICE'); return showDoc('Third-party notices', `<pre>${esc(t)}</pre>`); }
    if (k === 'start') return showDoc('Quick start', `<ol><li>Enter or paste time and release (%) in the sheet, or choose <b>Import Excel / CSV</b>. Add formulations with the + column button.</li><li>Open <b>Cost (MTC)</b> and choose <b>Calculate</b>. The curve is the mean over LOWESS spans; the band is the range across spans.</li><li>Open <b>Model fits</b> to fit kinetic models and compare goodness of fit.</li><li>Use <b>Export</b> for a workbook, tables or figures, and <b>Save</b> to keep everything in a .rlab project.</li></ol><p>Replicates (n) are set by double-clicking the n chip in a formulation header. SD and n only draw error bars; they do not enter the cost calculation.</p>`);
    if (k === 'cost') return showDoc('Reading the cost results', `<dl><dt>Cost</dt><dd>Minutes needed to release one more 1% of the dose, at a given amount released. A flat cost means the same time for every extra 1%.</dd><dt>C(10), C(50), C(90)</dt><dd>The cost at 10, 50 and 90% released (Details). “–” where the data do not reach that amount; nothing is extrapolated.</dd><dt>Cost ratio</dt><dd>Cost at the last level ÷ cost at the first, over the levels every selected formulation reaches (main table, levels shown under each value). 1 means flat cost over those levels.</dd><dt>C′ (C prime)</dt><dd>Average cost between the first and last level the data support: the time taken divided by the % released (min per %). It scales with release speed and depends on the levels, and it does not show the shape, so compare it between formulations only over the same levels (C′_common in Details).</dd></dl><p>ReleaseLab assigns no class. Read the shape from the costs at 10, 50 and 90%, C′ and the cost curves. Ranges show sensitivity to the smoothing span only; they are not confidence intervals.</p>`);
    if (k === 'keys') return showDoc('Keyboard shortcuts', `<dl><dt>Ctrl+O / Ctrl+S / Ctrl+I</dt><dd>Open project / Save project / Import data</dd><dt>Ctrl+C / Ctrl+V</dt><dd>Copy / paste cells (Excel ranges paste into the sheet)</dd><dt>Double-click the n chip</dt><dd>Enter the number of replicates</dd><dt>Esc</dt><dd>Close a menu or dialog</dd></dl>`);
  }
  $('#btnHelp').onclick = () => dropdown($('#btnHelp'), 'help', HELP);
  $('#btnAbout').onclick = () => dropdown($('#btnAbout'), 'about', ABOUT);
  $('#dlgClose').onclick = () => { $('#dlg').hidden = true; };
  $('#dlg').addEventListener('mousedown', (e) => { if (e.target.id === 'dlg') $('#dlg').hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('#dlg').hidden) $('#dlg').hidden = true; else if (!$('#menu').hidden) closeMenu(); } });
  $('#menu').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.help || b.dataset.about; if (k) { closeMenu(); openDoc(k); } });
  $('#menu').addEventListener('click', async (e) => {
    const k = e.target.dataset.x; if (!k) return; closeMenu(); let p = null;
    if (k === 'xlsx') p = await window.api.exportXlsx({ sheets: resultSheets(), defaultName: 'releaselab_results.xlsx' });
    if (k === 'csv') { const files = {}; for (const [n, rows] of Object.entries(resultSheets())) files[`${n}.csv`] = toCsv(rows); p = await window.api.exportCsvFolder({ files }); }
    if (k === 'figs') { const files = {}; for (const f of allFigures()) { files[`${f.name}.svg`] = f.svg; files[`${f.name}.png`] = { base64: await window.Plot.toPng(f.svg, 300) }; } p = await window.api.exportCsvFolder({ files }); }
    if (k === 'curves') { const run = nowFresh(state.run), files = {}; run.results.forEach((r) => { files[`curve_${r.name}.csv`] = toCsv([['t_min', 'f_percent'], ...Array.from(r.tg).map((t, i) => [t, r.f[i]])]); }); p = await window.api.exportCsvFolder({ files }); }
    setStatus(p ? `Saved to ${p}` : 'Cancelled.');
  });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#menu') && !e.target.closest('#btnExport') && !e.target.closest('#btnHelp') && !e.target.closest('#btnAbout')) closeMenu(); });

  // ---- settings drawer --------------------------------------------------------------------------
  function drawerHtml() {
    const f = (arr) => arr.map(([k, l, st]) => `<div class="field"><label>${l}</label><input type="number" step="${st}" data-set="${k}" value="${state.settings[k]}"></div>`).join('');
    return `<div class="row" style="justify-content:space-between"><h2 style="margin:0">Settings</h2><button id="closeDrawer">Close</button></div><h3>Marginal time-cost</h3>
      <div class="note">Smoothed curve: LOWESS at each span, isotonic regression, then monotone cubic interpolation of t(Q) at fixed increments of dose. The cost is the combined value over spans (see Advanced) and the band is their range. SD and n are not used.</div>${f(SETTINGS)}
      <details><summary>Advanced</summary>${f(ADV)}<div class="field"><label>Combine spans by</label><select data-setsel="combine"><option value="mean" ${CW(state.settings) === 'mean' ? 'selected' : ''}>mean (manuscript)</option><option value="median" ${CW(state.settings) === 'median' ? 'selected' : ''}>median</option></select></div></details>`;
  }
  function toggleDrawer() {
    const d = $('#drawer'); if (!d.hidden) { d.hidden = true; return; }
    d.innerHTML = drawerHtml(); d.hidden = false; $('#closeDrawer').onclick = () => { d.hidden = true; };
  }
  $('#drawer').addEventListener('change', (e) => {
    if (e.target.dataset.setsel) { state.settings[e.target.dataset.setsel] = e.target.value; state.ver++; renderView(); return; }
    const k = e.target.dataset.set; if (!k) return; const v = Number(e.target.value); if (!Number.isFinite(v)) { e.target.value = state.settings[k]; return; }
    if (k === 'dQ' && state.settings.qStart === state.settings.dQ / 2) state.settings.qStart = v / 2;
    state.settings[k] = v; state.ver++; renderView();
  });

  // ---- boot -------------------------------------------------------------------------------------
  async function boot() {
    state.info = await window.api.info(); state.settings = { ...state.info.defaults };
    sheet = S.mount($('#sheetHost'), state.model, { onEdit, onCommit, onStruct: () => renderView(), onModel(m) { state.model = m; }, undo, redo });
    state.last = JSON.stringify(state.model);
    $('#viewTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.dataset.view) setView(b.dataset.view); });
    const toggleFull = (on) => { const L = $('#layout'); const v = on === undefined ? !L.classList.contains('full') : on; L.classList.toggle('full', v); $('#btnFull').textContent = v ? '⤡' : '⤢'; $('#btnFull').title = v ? 'Back to the sheet (Esc)' : 'Expand to full window'; setTimeout(renderView, 60); };
    $('#btnFull').onclick = () => toggleFull();
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#layout').classList.contains('full') && !(e.target.matches && e.target.matches('input, select, textarea'))) toggleFull(false); });
    $('#btnOpen').onclick = () => openProject(); $('#btnSave').onclick = saveProject; $('#btnImport').onclick = importFile; $('#btnExport').onclick = toggleMenu; $('#btnSettings').onclick = toggleDrawer;
    window.api.onOpenPath(async (f) => { try { await openProject(await window.api.openPath(f)); } catch (e) { setStatus('Could not open: ' + e.message); } });
    try { const pend = await window.api.pendingOpen(); if (pend) await openProject(pend); } catch (e) { setStatus('Could not open: ' + e.message); }
    window.api.onMenu((m) => { if (m === 'save') saveProject(); if (m === 'open') openProject(); if (m === 'import') importFile(); if (/^(help|about):/.test(m)) openDoc(m.split(':')[1]); });
    document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.target.matches('input')) { const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } if (k === 'y') { e.preventDefault(); redo(); } } });
    // draggable divider
    const sp = $('#splitter'); let dragging = false;
    sp.addEventListener('mousedown', (e) => { dragging = true; e.preventDefault(); });
    document.addEventListener('mousemove', (e) => { if (dragging) $('#viewPane').style.width = `${Math.max(380, Math.min(window.innerWidth - 420, window.innerWidth - e.clientX))}px`; });
    document.addEventListener('mouseup', () => { if (dragging) { dragging = false; renderView(); } });
    let rt = null; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(renderView, 150); }).observe($('#viewBody'));
    renderView(); setStatus('');
    window.__app = { saveProject, openProject, toggleFull, state, mergeKin, sheet, renderView, calculate, fitModels, setView, toProfiles };
  }
  boot();
})();
