'use strict';
// The manuscript's smoothing pipeline for tabulated release profiles (Methods, "Re-analysis of publicly
// available release profiles"):
//   1. locally weighted regression (LOWESS) of release on time, at a chosen span;
//   2. isotonic regression (pool-adjacent-violators) to make the result non-decreasing;
//   3. the time at which each release level is reached, read from the constrained curve by monotone
//      cubic (PCHIP) interpolation of t as a function of Q, so the denominator of dt/dQ is exact.
// Every cost quantity is computed over a range of spans (default 0.40-0.90) and reported as a range.
//
// LOWESS follows the reference (Cleveland) algorithm as implemented in statsmodels: local linear fit,
// tricube weights on the k = floor(frac*n) nearest points, robustness iterations with bisquare weights (manuscript: 0).
// PCHIP follows scipy's PchipInterpolator (Fritsch-Carlson slopes, three-point end slopes).

function median(a) {
  const s = Array.from(a).sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** x ascending. Returns the fitted values at x. */
function lowess(x, y, frac, it = 3) {
  const n = x.length;
  let k = Math.floor(frac * n + 1e-10);
  k = Math.max(2, Math.min(n, k));
  const fit = new Float64Array(n);
  const rw = new Float64Array(n).fill(1);
  const range = x[n - 1] - x[0];
  for (let iter = 0; iter <= it; iter++) {
    let left = 0, right = k;
    for (let i = 0; i < n; i++) {
      while (right < n) {
        const d1 = x[i] - x[left], d2 = x[right] - x[i];
        if (d1 <= d2) break;
        left++; right++;
      }
      const h = Math.max(x[i] - x[left], x[right - 1] - x[i]);
      const h9 = 0.999 * h, h1 = 0.001 * h;
      const w = new Float64Array(right - left);
      let a = 0;
      for (let j = left; j < right; j++) {
        const r = Math.abs(x[j] - x[i]);
        if (r <= h9) {
          const wj = (r <= h1 ? 1 : Math.pow(1 - Math.pow(r / h, 3), 3)) * rw[j];
          w[j - left] = wj; a += wj;
        } else if (x[j] > x[i]) break;
      }
      if (a <= 0) { fit[i] = y[i]; continue; }
      for (let j = 0; j < w.length; j++) w[j] /= a;
      if (h > 0) {
        let xm = 0;
        for (let j = left; j < right; j++) xm += w[j - left] * x[j];
        let c = 0;
        for (let j = left; j < right; j++) c += w[j - left] * (x[j] - xm) * (x[j] - xm);
        if (Math.sqrt(c) > 0.001 * range) {
          const b = (x[i] - xm) / c;
          for (let j = left; j < right; j++) w[j - left] *= b * (x[j] - xm) + 1;
        }
      }
      let s = 0;
      for (let j = left; j < right; j++) s += w[j - left] * y[j];
      fit[i] = s;
    }
    if (iter === it) break;
    const res = Array.from(y, (v, i) => Math.abs(v - fit[i]));
    const sorted = res.slice().sort((p, q) => p - q);
    const m1 = n >> 1;
    const cmad = n % 2 === 0 ? 3 * (sorted[m1] + sorted[n - m1 - 1]) : 6 * sorted[m1];
    let meanAbsY = 0; for (const v of y) meanAbsY += Math.abs(v); meanAbsY /= n;
    if (cmad < 1e-7 * meanAbsY) break;
    const c9 = 0.999 * cmad, c1 = 0.001 * cmad;
    for (let i = 0; i < n; i++) {
      const r = res[i];
      rw[i] = r <= c1 ? 1 : r > c9 ? 0 : Math.pow(1 - (r / cmad) * (r / cmad), 2);
    }
  }
  return fit;
}

/** Pool-adjacent-violators, equal weights, non-decreasing. */
function isotonic(y) {
  const val = [], cnt = [];
  for (const v of y) {
    val.push(v); cnt.push(1);
    while (val.length > 1 && val[val.length - 2] > val[val.length - 1]) {
      const c = cnt[cnt.length - 1] + cnt[cnt.length - 2];
      const m = (val[val.length - 1] * cnt[cnt.length - 1] + val[val.length - 2] * cnt[cnt.length - 2]) / c;
      val.length -= 2; cnt.length -= 2; val.push(m); cnt.push(c);
    }
  }
  const out = [];
  val.forEach((m, i) => { for (let j = 0; j < cnt[i]; j++) out.push(m); });
  return out;
}

function edgeSlope(h0, h1, m0, m1) {
  let d = ((2 * h0 + h1) * m0 - h0 * m1) / (h0 + h1);
  if (Math.sign(d) !== Math.sign(m0)) d = 0;
  else if (Math.sign(m0) !== Math.sign(m1) && Math.abs(d) > 3 * Math.abs(m0)) d = 3 * m0;
  return d;
}

/** Monotone cubic interpolant through strictly increasing x. Returns a function that is NaN outside [x0, xn]. */
function pchip(x, y) {
  const n = x.length;
  const h = [], m = [];
  for (let i = 0; i < n - 1; i++) { h.push(x[i + 1] - x[i]); m.push((y[i + 1] - y[i]) / h[i]); }
  const d = new Array(n).fill(0);
  if (n === 2) { d[0] = d[1] = m[0]; }
  else {
    for (let i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] > 0) {
        const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
        d[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
      }
    }
    d[0] = edgeSlope(h[0], h[1], m[0], m[1]);
    d[n - 1] = edgeSlope(h[n - 2], h[n - 3], m[n - 2], m[n - 3]);
  }
  return (q) => {
    if (!(q >= x[0] - 1e-12 && q <= x[n - 1] + 1e-12)) return NaN;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (x[mid] <= q) lo = mid; else hi = mid; }
    const t = (q - x[lo]) / h[lo], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[lo] + (t3 - 2 * t2 + t) * h[lo] * d[lo] + (-2 * t3 + 3 * t2) * y[lo + 1] + (t3 - t2) * h[lo] * d[lo + 1];
  };
}

/** The spans used: lo, lo+step, ... hi (inclusive). */
function spanList(lo, hi, step) {
  const out = [];
  const n = Math.max(0, Math.round((hi - lo) / step + 1e-9));
  for (let i = 0; i <= n; i++) out.push(Math.round((lo + i * step) * 1e9) / 1e9);
  return out;
}

/**
 * One span: smoothed monotone profile and its inverse.
 * t, m include the t = 0 row. Returns { iso, tOfQ (fn), qMax }.
 */
function smoothOne(t, m, span, it) {
  const iso = isotonic(Array.from(lowess(t, m, span, it === undefined ? 0 : it)));
  const qs = [], ts = [];
  for (let i = 0; i < iso.length; i++) {
    if (!qs.length || iso[i] > qs[qs.length - 1]) { qs.push(iso[i]); ts.push(t[i]); }
  }
  if (qs.length < 2) return { iso, tOfQ: () => NaN, qMax: qs[0] || 0 };
  return { iso, tOfQ: pchip(qs, ts), qMax: qs[qs.length - 1] };
}

module.exports = { lowess, isotonic, pchip, spanList, smoothOne, median };
