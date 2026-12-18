'use strict';
// Minimal SVG plotting: lines, points, error bars, shaded bands, log axes, footnotes.
// Output is a self-contained SVG string, so on-screen, SVG and PNG exports are identical.
(function () {
  const PALETTE = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#7A7A7A', '#B2182B'];
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function niceTicks(lo, hi, n = 6) {
    if (!(hi > lo)) { hi = lo + 1; }
    const span = hi - lo, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag, step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, t = [];
    for (let v = a; v <= b + step * 1e-9; v += step) t.push(Math.round(v / step) * step);
    return { ticks: t, lo: a, hi: b };
  }
  function logTicks(lo, hi) {
    const a = Math.floor(Math.log10(lo)), b = Math.ceil(Math.log10(hi)), t = [];
    for (let e = a; e <= b; e++) for (const m of [1, 2, 5]) { const v = m * Math.pow(10, e); if (v >= lo * 0.999 && v <= hi * 1.001) t.push(v); }
    return t;
  }
  const fmt = (v) => (Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(0) : String(Math.round(v * 1e6) / 1e6));

  /**
   * opts: { width, height, title, xlabel, ylabel, yLog, xmin,xmax,ymin,ymax,
   *         series:[{name,color,dash,line,points,x,y,lo,hi,sdx,sdy,eylo,eyhi,label}], hlines:[y], footnote:[lines] }
   */
  function plot(opts) {
    const W = opts.width || 640;
    const maxCh = Math.max(40, Math.floor((W - 72) / 5.1)), foot = [];
    for (const line of opts.footnote || []) { let cur = ''; for (const w of String(line).split(' ')) { if ((cur + ' ' + w).trim().length > maxCh && cur) { foot.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) foot.push(cur); }
    let H = (opts.height || 400) + foot.length * 13;
    const S = opts.series.filter((s) => s.x && s.x.length);
    // legend: one entry per named series; sits top (under the title), right, left or bottom
    const entries = S.filter((s, i) => s.name && !s.noLabel).map((s) => ({ name: s.name, c: s.color || PALETTE[S.indexOf(s) % PALETTE.length], dash: s.dash, w: 34 + String(s.name).length * 6.6 }));
    const side = ['top', 'right', 'left', 'bottom'].includes(opts.legend) ? opts.legend : 'top';
    const LH = 19, maxW = Math.max(0, ...entries.map((e) => e.w));
    const m = { l: 62, r: 22, t: opts.title ? 30 : 14, b: 46 + foot.length * 13 };
    let rows = [], lgH = 0;
    if (entries.length) {
      if (side === 'right') m.r = 26 + maxW;
      else if (side === 'left') m.l = 62 + maxW + 16;
      else {
        const avail = W - 62 - 20; let cur = [], cw = 0;
        for (const e of entries) { if (cur.length && cw + e.w > avail) { rows.push(cur); cur = []; cw = 0; } cur.push(e); cw += e.w; }
        if (cur.length) rows.push(cur);
        lgH = rows.length * LH + 4;
        if (side === 'top') m.t += lgH + 4; else m.b += lgH + 4;
      }
    }
    H += lgH + (entries.length && lgH ? 8 : 0);
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    let xs = [], ys = [];
    for (const s of S) {
      xs.push(...s.x);
      for (const arr of [s.y, s.lo, s.hi]) if (arr) ys.push(...arr.filter(Number.isFinite));
      if (s.sdy) s.y.forEach((v, i) => { ys.push(v - s.sdy[i], v + s.sdy[i]); });
      if (s.eylo) s.y.forEach((v, i) => { if (Number.isFinite(s.eylo[i]) && Number.isFinite(s.eyhi[i])) ys.push(s.eylo[i], s.eyhi[i]); });
    }
    if (opts.hlines) ys.push(...opts.hlines);
    ys = ys.filter((v) => Number.isFinite(v) && (!opts.yLog || v > 0));
    if (!xs.length || !ys.length) return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><text x="20" y="30" font-size="13" fill="#666">No data to plot.</text></svg>`;
    let x0 = opts.xmin !== undefined ? opts.xmin : Math.min(...xs), x1 = opts.xmax !== undefined ? opts.xmax : Math.max(...xs);
    const xt = niceTicks(x0, x1); if (opts.xmin === undefined) x0 = xt.lo; if (opts.xmax === undefined) x1 = xt.hi;
    let y0 = opts.ymin !== undefined ? opts.ymin : Math.min(...ys), y1 = opts.ymax !== undefined ? opts.ymax : Math.max(...ys);
    let yticks;
    if (opts.yLog) {
      if (opts.ymin === undefined) y0 = Math.pow(10, Math.floor(Math.log10(y0)));
      if (opts.ymax === undefined) y1 = Math.pow(10, Math.ceil(Math.log10(y1)));
      yticks = logTicks(y0, y1);
    } else {
      const yt = niceTicks(Math.min(y0, opts.ymin !== undefined ? y0 : 0), y1); if (opts.ymin === undefined) y0 = yt.lo; if (opts.ymax === undefined) y1 = yt.hi; yticks = yt.ticks;
    }
    const X = (v) => m.l + ((v - x0) / (x1 - x0)) * pw;
    const Y = (v) => (opts.yLog ? m.t + ph - ((Math.log10(Math.max(v, y0)) - Math.log10(y0)) / (Math.log10(y1) - Math.log10(y0))) * ph
      : m.t + ph - ((v - y0) / (y1 - y0)) * ph);
    let g = '';
    // grid + ticks
    for (const t of xt.ticks) if (t >= x0 - 1e-9 && t <= x1 + 1e-9) g += `<line x1="${X(t)}" x2="${X(t)}" y1="${m.t}" y2="${m.t + ph}" stroke="#e6e6e6"/><text x="${X(t)}" y="${m.t + ph + 16}" text-anchor="middle" font-size="11" fill="#333">${fmt(t)}</text>`;
    for (const t of yticks) if (t >= y0 * (opts.yLog ? 0.999 : 1) - 1e-9 && t <= y1 * 1.001 + 1e-9) g += `<line x1="${m.l}" x2="${m.l + pw}" y1="${Y(t)}" y2="${Y(t)}" stroke="#e6e6e6"/><text x="${m.l - 6}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="#333">${fmt(t)}</text>`;
    g += `<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="#444"/>`;
    for (const h of opts.hlines || []) g += `<line x1="${m.l}" x2="${m.l + pw}" y1="${Y(h)}" y2="${Y(h)}" stroke="#777" stroke-dasharray="5,4"/>`;
    // series
    let sg = '';
    const ends = [];
    S.forEach((s, i) => {
      const c = s.color || PALETTE[i % PALETTE.length];
      if (s.lo && s.hi) {
        const pts = [];
        s.x.forEach((x, k) => { if (Number.isFinite(s.hi[k])) pts.push([X(x), Y(s.hi[k])]); });
        for (let k = s.x.length - 1; k >= 0; k--) if (Number.isFinite(s.lo[k])) pts.push([X(s.x[k]), Y(s.lo[k])]);
        if (pts.length > 2) sg += `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="${c}" fill-opacity="${s.bandOpacity || 0.16}" stroke="none"/>`;
      }
      if (s.line !== false) {
        let d = ''; let pen = false;
        s.x.forEach((x, k) => { const y = s.y[k]; if (!Number.isFinite(y) || (opts.yLog && y <= 0)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(x).toFixed(2)},${Y(y).toFixed(2)}`; pen = true; });
        sg += `<path d="${d}" fill="none" stroke="${c}" stroke-width="${s.width || 1.8}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`;
      }
      if (s.eylo) s.x.forEach((x, k) => { const lo = s.eylo[k], hi = s.eyhi[k]; if (!(Number.isFinite(lo) && Number.isFinite(hi)) || hi - lo <= 0) return; sg += `<line x1="${X(x)}" x2="${X(x)}" y1="${Y(lo)}" y2="${Y(hi)}" stroke="${c}"/><line x1="${X(x) - 3}" x2="${X(x) + 3}" y1="${Y(lo)}" y2="${Y(lo)}" stroke="${c}"/><line x1="${X(x) - 3}" x2="${X(x) + 3}" y1="${Y(hi)}" y2="${Y(hi)}" stroke="${c}"/>`; });
      if (s.sdy) s.x.forEach((x, k) => { if (!(s.sdy[k] > 0)) return; const lo = s.y[k] - s.sdy[k], hi = s.y[k] + s.sdy[k]; sg += `<line x1="${X(x)}" x2="${X(x)}" y1="${Y(lo)}" y2="${Y(hi)}" stroke="${c}"/><line x1="${X(x) - 3}" x2="${X(x) + 3}" y1="${Y(lo)}" y2="${Y(lo)}" stroke="${c}"/><line x1="${X(x) - 3}" x2="${X(x) + 3}" y1="${Y(hi)}" y2="${Y(hi)}" stroke="${c}"/>`; });
      if (s.points) s.x.forEach((x, k) => { if (Number.isFinite(s.y[k])) sg += `<circle cx="${X(x)}" cy="${Y(s.y[k])}" r="${s.r || 3.4}" fill="${s.hollow ? '#fff' : c}" stroke="${s.hollow ? c : '#fff'}" stroke-width="${s.hollow ? 1.4 : 0.8}"/>`; });
    });
    const cid = 'clip' + Math.random().toString(36).slice(2, 8);
    g += `<defs><clipPath id="${cid}"><rect x="${m.l - 5}" y="${m.t - 5}" width="${pw + 10}" height="${ph + 10}"/></clipPath></defs><g clip-path="url(#${cid})">${sg}</g>`;
    // legend (draggable in the app; snaps to top / right / left / bottom)
    if (entries.length) {
      let items = '', bx0, by0, bw, bh;
      const swatch = (e, x, y) => `<line x1="${x}" x2="${x + 22}" y1="${y}" y2="${y}" stroke="${e.c}" stroke-width="2"${e.dash ? ` stroke-dasharray="${e.dash}"` : ''}/><circle cx="${x + 11}" cy="${y}" r="3.2" fill="${e.c}" stroke="#fff" stroke-width="0.7"/><text x="${x + 28}" y="${y + 4}" font-size="11.5" fill="#222">${esc(e.name)}</text>`;
      if (side === 'top' || side === 'bottom') {
        bx0 = m.l; by0 = side === 'top' ? (opts.title ? 28 : 6) : m.t + ph + 42; bw = Math.max(...rows.map((r) => r.reduce((a, e) => a + e.w, 0))); bh = rows.length * LH;
        rows.forEach((r, ri) => { let x = bx0; r.forEach((e) => { items += swatch(e, x, by0 + ri * LH + 9); x += e.w; }); });
      } else {
        bx0 = side === 'right' ? m.l + pw + 14 : 30; by0 = m.t + 4; bw = maxW; bh = entries.length * LH;
        entries.forEach((e, i) => { items += swatch(e, bx0, by0 + i * LH + 9); });
      }
      g += `<g class="plotlegend" data-side="${side}" style="cursor:move"><rect x="${bx0 - 6}" y="${by0 - 3}" width="${bw + 8}" height="${bh + 6}" rx="4" fill="#fff" fill-opacity="0.01" stroke="none"/>${items}</g>`;
    }
    // axis labels, title, footnote
    g += `<text x="${m.l + pw / 2}" y="${m.t + ph + 34}" text-anchor="middle" font-size="12.5" fill="#111">${esc(opts.xlabel || '')}</text>`;
    g += `<text transform="translate(16 ${m.t + ph / 2}) rotate(-90)" text-anchor="middle" font-size="12.5" fill="#111">${esc(opts.ylabel || '')}</text>`;
    if (opts.title) g += `<text x="${m.l}" y="19" font-size="13.5" font-weight="600" fill="#111">${esc(opts.title)}</text>`;
    foot.forEach((l, i) => { g += `<text x="${m.l}" y="${H - foot.length * 13 + 12 + i * 13 - 4}" font-size="10" fill="#555">${esc(l)}</text>`; });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-px="${m.l}" data-py="${m.t}" data-pw="${pw}" data-ph="${ph}" font-family="Segoe UI, Helvetica, Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/>${g}</svg>`;
  }

  /** Rasterise an SVG string to a PNG at the given dpi (default 300). Returns base64. */
  function toPng(svg, dpi = 300) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const w = Number(/width="(\d+(\.\d+)?)"/.exec(svg)[1]), h = Number(/height="(\d+(\.\d+)?)"/.exec(svg)[1]);
      const k = dpi / 96;
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png').split(',')[1]);
      };
      img.onerror = reject;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }

  window.Plot = { plot, toPng, PALETTE };
})();
