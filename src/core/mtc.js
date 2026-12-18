'use strict';
// Marginal time-cost (MTC) of a tabulated release profile: the manuscript's procedure, nothing else.
//
//   1. Locally weighted regression (LOWESS) is applied to the mean profile.
//   2. The result is constrained to be non-decreasing by isotonic regression.
//   3. The time at which each fixed increment of dose is released is read from the constrained curve by
//      monotone cubic interpolation, so the denominator of dt/dQ is exact.
//   4. Cost = (t(L_{i+1}) - t(L_i)) / dQ, plotted at the midpoint of the increment.
//   5. Because the smoothing span is a free parameter, every cost quantity is computed for every span from
//      0.4 to 0.9 and reported with the resulting range, never at a single chosen span.
//
// SD and n play no part in the calculation (they only draw error bars on the release plot).
const PAPER = require('./paper');
const util = require('./util');
// The per-span values are combined by the mean (manuscript) or the median, per the `combine` setting.
let COMBINE = 'mean';
const central = (a) => (COMBINE === 'median' ? util.median(a) : util.mean(a));
const useCombine = (S) => { COMBINE = S && S.combine === 'median' ? 'median' : 'mean'; };

const DEFAULTS = Object.freeze({
  source: 'smooth',    // always the manuscript pipeline (LOWESS); kept for old saved projects
  spanLo: 0.4, spanHi: 0.9, spanStep: 0.1,      // manuscript: spans 0.4, 0.5, ... 0.9 (six spans)
  combine: 'mean',     // how per-span values are combined into the point: 'mean' (manuscript) or 'median'
  robustIter: 0,       // LOWESS robustness iterations (manuscript: 0)
  dQ: 2,               // increment of dose (%): cost at 6% is taken over 5 to 7%
  qStart: 1,           // first level (%): levels 1, 3, 5, ... so the midpoints are 2, 4, 6, ...
  reachMin: 0.9,       // a level is shown only if this fraction of the spans reach it
  txLevels: [10, 50, 90],  // anchors: cost at these amounts (%) released, plus the last supported level
});

const FIT_SD_FLOOR = 0.5;   // only used to keep 1/SD weights finite in the kinetic fits

function withDefaults(s) {
  const o = Object.assign({}, DEFAULTS, s || {});
  o.source = 'smooth';   // LOWESS pipeline only; no observed-data mode
  return o;
}

/** Fit weights: SD with a floor (kinetic fits only). */
function bandWidths(sd, floor) {
  const f = floor === undefined ? FIT_SD_FLOOR : floor;
  return sd.map((x, j) => (j === 0 ? 0 : Math.max(x, f)));
}

function levelGrid(top, dQ, qStart) {
  const L = [];
  for (let q = qStart; q <= top + 1e-9; q += dQ) L.push(Math.round(q * 1e9) / 1e9);
  return L;
}

function costsFromTimes(tl, levels) {
  const c = new Float64Array(Math.max(0, levels.length - 1));
  for (let i = 0; i < c.length; i++) c[i] = (tl[i + 1] - tl[i]) / (levels[i + 1] - levels[i]);
  return c;
}

const rng = (arr) => {
  const f = arr.filter(Number.isFinite);
  return f.length ? { lo: Math.min(...f), hi: Math.max(...f), med: central(f), n: f.length } : { lo: NaN, hi: NaN, med: NaN, n: 0 };
};

/**
 * Whole analysis of one profile. `profile` = { name, t, m } (t includes the t = 0 row; s and n are ignored).
 * Returns the per-level table (median over spans, min and max across spans), the per-span cost matrix C and
 * the central span's smoothed curve for plotting.
 */
function analyseProfile(profile, settings) {
  const S = withDefaults(settings); useCombine(S);
  if (S.source === 'raw') return analyseRaw(profile, S);
  const { t, m } = profile;
  const spans = PAPER.spanList(S.spanLo, Math.max(S.spanLo, S.spanHi), Math.max(1e-6, S.spanStep));
  const sm = spans.map((sp) => PAPER.smoothOne(t, m, sp, S.robustIter));
  const tops = sm.map((s) => s.qMax);
  const levels = levelGrid(Math.max(...tops), S.dQ, S.qStart);
  const times = sm.map((s) => levels.map((L) => s.tOfQ(L)));
  const C = times.map((tl) => (levels.length >= 2 ? Array.from(costsFromTimes(tl, levels)) : []));
  const nc = Math.max(0, levels.length - 1);
  const mid = levels.slice(0, -1).map((q, i) => (q + levels[i + 1]) / 2);
  const N = spans.length;

  const c = [], lo = [], hi = [], reach = [];
  for (let i = 0; i < nc; i++) {
    const r = rng(C.map((row) => row[i]));
    c.push(r.med); lo.push(r.lo); hi.push(r.hi); reach.push(N ? r.n / N : NaN);
  }
  const keep = reach.map((r) => r >= S.reachMin);
  const tl = levels.map((_, i) => central(times.map((row) => row[i]).filter(Number.isFinite)));

  // Smoothed curve drawn on the release plot: the central span, LOWESS then isotonic, joined by a monotone cubic.
  const j = Math.floor((N - 1) / 2), T = t[t.length - 1], K = 400, h = T / K;
  const curve = PAPER.pchip(t, sm[j].iso);
  const tg = new Float64Array(K + 1), f = new Float64Array(K + 1);
  for (let k = 0; k <= K; k++) { tg[k] = k * h; f[k] = curve(Math.min(tg[k], T)); }

  // Advisory only (not part of the manuscript): levels within one percentage point of the curve's own top.
  const ceiling = central(tops);
  const plateauFlag = mid.map((_, i) => levels[i + 1] > ceiling - 1);
  const warnings = [];
  if (t.length - 1 < 4) warnings.push('Fewer than four sampling points: LOWESS has very little to smooth.');
  const nonMono = [];
  for (let i = 1; i < t.length; i++) if (m[i] < m[i - 1] - 1e-12) nonMono.push(`${t[i]} min`);
  if (nonMono.length) warnings.push(`Means decrease at ${nonMono.join(', ')}: the isotonic step makes the curve non-decreasing.`);

  // Cost at each sampling time, on the sampling times themselves (no dQ grid, no inversion, no interpolation of
  // the cost): for each span, the smoothed non-decreasing amounts Q_s(t_k) at the sampling times give
  // c(t_j) = (t_{j+1} - t_{j-1}) / (Q_s(t_{j+1}) - Q_s(t_{j-1})), one-sided at the last point.
  // Where the smoothed curve is flat the cost is undefined. Median over spans, range across spans.
  const byTime = [];
  for (let jt = 1; jt < t.length; jt++) {
    const a = Math.max(jt - 1, 0), b = Math.min(jt + 1, t.length - 1);
    const q = [], cc = [];
    sm.forEach((sp) => {
      q.push(sp.iso[jt]);
      const dq = sp.iso[b] - sp.iso[a];
      cc.push(dq > 1e-9 ? (t[b] - t[a]) / dq : NaN);
    });
    const rq = rng(q), rc = rng(cc);
    byTime.push({ t: t[jt], q: rq.med, q_lo: rq.lo, q_hi: rq.hi, c: rc.med, c_lo: rc.lo, c_hi: rc.hi, reach: N ? rc.n / N : NaN, shown: N ? rc.n / N >= S.reachMin : false, from: t[a], to: t[b] });
  }
  const table = [];
  for (let i = 0; i < nc; i++) {
    table.push({ level: levels[i], q_mid: mid[i], c: c[i], c_lo: lo[i], c_hi: hi[i], reach: reach[i], plateau_flag: plateauFlag[i], shown: keep[i] });
  }
  return { settings: S, name: profile.name, spans, nSpans: N, tg, f, levels, mid, c, lo, hi, reach, keep, C, table, byTime, tl, ceiling, plateauFlag, warnings };
}

/**
 * Observed data only: no LOWESS, no isotonic step, no interpolation. The cost of each interval between two
 * consecutive sampling points is dt/dQ from the measured values, placed at the mean amount of the two points.
 * Intervals where the measured amount does not increase have no defined cost and are left out (and reported).
 */
function analyseRaw(profile, S) {
  const { t, m } = profile;
  const levels = [], mid = [], c = [], tl = [], byTime = [], skipped = [];
  for (let i = 0; i + 1 < t.length; i++) {
    const dq = m[i + 1] - m[i], dt = t[i + 1] - t[i];
    if (!(dq > 0)) { skipped.push(`${t[i]}–${t[i + 1]} min`); continue; }
    const cost = dt / dq;
    levels.push(m[i]); tl.push(t[i]);
    mid.push((m[i] + m[i + 1]) / 2); c.push(cost);
    byTime.push({ t: t[i + 1], q: m[i + 1], q_lo: m[i + 1], q_hi: m[i + 1], c: cost, c_lo: cost, c_hi: cost, reach: 1, shown: true, from: t[i] });
  }
  const top = Math.max(...m);
  const plateauFlag = mid.map((q) => q > top - 1);
  const warnings = [];
  if (skipped.length) warnings.push(`No cost for ${skipped.join(', ')}: the measured amount does not increase over the interval (observed data are used as they are).`);
  if (c.length < 2) warnings.push('Fewer than two intervals with a defined cost.');
  const n = c.length;
  const table = mid.map((q, i) => ({ level: levels[i], q_mid: q, c: c[i], c_lo: c[i], c_hi: c[i], reach: 1, plateau_flag: plateauFlag[i], shown: true }));
  return { settings: S, name: profile.name, raw: true, spans: [], nSpans: 1, tg: Float64Array.from(t), f: Float64Array.from(m), levels, mid, c, lo: c.slice(), hi: c.slice(),
    reach: new Array(n).fill(1), keep: new Array(n).fill(true), C: [c.slice()], table, byTime, tl, ceiling: top, plateauFlag, warnings };
}

// ---- shape comparison and descriptors ---------------------------------------------------

function supported(res) {
  const idx = [];
  res.keep.forEach((k, i) => { if (k) idx.push(i); });
  return idx;
}

/**
 * Average cost between two levels of one profile (indices into res.mid), per span, then combined across spans.
 *   C' = mean of c(a), ..., c(b) = (time at the end of level b - time at the start of level a) / (% released between them), min per %.
 * A span contributes only if every cost from a to b is finite; the value is shown only if at least reachMin of the spans contribute.
 */
function avgBetween(res, ia, ib, reachMin) {
  useCombine(res.settings);
  if (ia === undefined || ib === undefined || ib < ia) return null;
  const rm = reachMin === undefined ? 0.9 : reachMin;
  const vals = [];
  res.C.forEach((row) => {
    let sum = 0;
    for (let i = ia; i <= ib; i++) { if (!Number.isFinite(row[i])) return; sum += row[i]; }
    vals.push(sum / (ib - ia + 1));
  });
  if (!res.C.length || vals.length / res.C.length < rm) return null;
  const r = rng(vals);
  return { v: r.med, lo: r.lo, hi: r.hi, from: res.mid[ia], to: res.mid[ib] };
}

/**
 * Cost ratio between two levels of one profile: c(b) / c(a) per span, then combined across spans (mean or median) with the
 * min-max range. A span contributes only if both costs are finite and positive; shown only if at least reachMin of the spans do.
 */
function ratioBetween(res, ia, ib, reachMin) {
  useCombine(res.settings);
  if (ia === undefined || ib === undefined || ia < 0 || ib < 0 || ia === ib) return null;
  const rm = reachMin === undefined ? 0.9 : reachMin;
  const vals = [];
  res.C.forEach((row) => { const c0 = row[ia], c1 = row[ib]; if (Number.isFinite(c0) && Number.isFinite(c1) && c0 > 0 && c1 > 0) vals.push(c1 / c0); });
  if (!res.C.length || vals.length / res.C.length < rm) return null;
  const r = rng(vals);
  return { v: r.med, lo: r.lo, hi: r.hi, from: res.mid[ia], to: res.mid[ib] };
}

function compareProfiles(results) {
  if (results.length) useCombine(results[0].settings);
  const sets = results.map((r) => new Set(supported(r).map((i) => r.mid[i])));
  const commonMid = [...sets[0] || []].filter((q) => sets.every((s) => s.has(q))).sort((a, b) => a - b);
  const perProfile = results.map((r) => {
    const ix = commonMid.map((q) => r.mid.indexOf(q));
    const ref = ix[0];
    const cols = ix.map((i) => rng(r.C.map((row) => row[i] / row[ref])));
    const rm = r.settings.reachMin;
    const win = ix.length >= 1 ? avgBetween(r, r.mid.indexOf(commonMid[0]), r.mid.indexOf(commonMid[commonMid.length - 1]), rm) : null;
    const own = supported(r);
    const full = own.length >= 1 ? avgBetween(r, own[0], own[own.length - 1], rm) : null;
    return { name: r.name, normalised: { mid: commonMid, c: cols.map((x) => x.med), lo: cols.map((x) => x.lo), hi: cols.map((x) => x.hi) },
      cAvg: full, cAvgCommon: win,
      costRatio: ix.length >= 2 ? ratioBetween(r, ix[0], ix[ix.length - 1], rm) : null };
  });
  return { commonMid, perProfile };
}

// ---- cost at chosen amounts released and the change between them ----------------------------

/** Cost at amount Q (%): exact at a midpoint, else log-linear between supported midpoints; NaN if not covered. */
function costAtQ(mid, keep, cvec, Q) {
  for (let i = 0; i < mid.length; i++) {
    if (Math.abs(mid[i] - Q) < 1e-9) return keep[i] && cvec[i] > 0 ? cvec[i] : NaN;
  }
  for (let i = 0; i + 1 < mid.length; i++) {
    if (Q > mid[i] && Q < mid[i + 1]) {
      if (!keep[i] || !keep[i + 1]) return NaN;
      const a = cvec[i], b = cvec[i + 1];
      if (!(a > 0 && b > 0)) return NaN;
      const w = (Q - mid[i]) / (mid[i + 1] - mid[i]);
      return Math.exp(Math.log(a) * (1 - w) + Math.log(b) * w);
    }
  }
  return NaN;
}

/**
 * Anchors: cost at Q = txLevels (default 10 and 50 %) and at the last supported level. Each anchor is the median over
 * spans with the range across spans. For every pair of anchors the ratio and the difference are computed span by span
 * and reported the same way (median and range). Nothing is declared significant or resolved.
 */
function txMetrics(res, Qs, reachMin) {
  useCombine(res.settings);
  const N = res.C.length, rm = reachMin === undefined ? 0.9 : reachMin;
  const at = (cvec, Q) => costAtQ(res.mid, res.keep, cvec, Q);
  const step = res.mid.length > 1 ? res.mid[1] - res.mid[0] : 10;
  const nearCeil = (Q) => res.mid.some((q, i) => res.plateauFlag[i] && Math.abs(q - Q) <= step / 2 + 1e-9);
  const mk = (label, Q, isLast) => {
    const v = res.C.map((row) => at(row, Q));
    const r = rng(v);
    const reach = N ? r.n / N : NaN;
    const c = at(res.c, Q);
    const reached = Number.isFinite(c) && (!N || reach >= rm);
    return { label, Q, isLast, c, reach, reached, nearCeiling: reached && nearCeil(Q), lo: r.lo, hi: r.hi, samples: v };
  };
  const levels = Qs.map((Q) => mk(`Q${Q}`, Q, false));
  const lastIdx = res.keep.lastIndexOf(true);
  if (lastIdx >= 0 && !Qs.includes(res.mid[lastIdx])) levels.push(mk('last', res.mid[lastIdx], true));
  else if (lastIdx >= 0) levels.find((l) => l.Q === res.mid[lastIdx]).isLast = true;
  const changes = [];
  for (let i = 0; i < levels.length; i++) for (let j = i + 1; j < levels.length; j++) {
    const a = levels[i], b = levels[j];
    const base = { from: a.label, to: b.label, fromQ: a.Q, toQ: b.Q };
    if (!a.reached || !b.reached) { changes.push({ ...base, ok: false, reason: `${!a.reached ? a.label : b.label} not reached` }); continue; }
    const ratios = [], diffs = [];
    for (let k = 0; k < N; k++) { const x = a.samples[k], y = b.samples[k]; if (Number.isFinite(x) && Number.isFinite(y) && x > 0) { ratios.push(y / x); diffs.push(y - x); } }
    const R = rng(ratios), D = rng(diffs);
    changes.push({ ...base, ok: true, ratio: { point: b.c / a.c, median: R.med, lo: R.lo, hi: R.hi, n: R.n }, diff: { point: b.c - a.c, median: D.med, lo: D.lo, hi: D.hi, n: D.n }, nUsed: ratios.length });
  }
  levels.forEach((l) => { delete l.samples; });
  return { levels, changes, reachMin: rm };
}

/** Per-profile descriptors: average cost over own and common levels, cost at the first level, anchors. The application assigns no class. */
function describeProfile(res, cmp) {
  const S = res.settings; useCombine(S);
  const own = supported(res);
  const first = own.length ? own[0] : undefined;
  const d = {
    cost_first_level: first !== undefined ? res.c[first] : NaN,
    q_first: first !== undefined ? res.mid[first] : NaN,
    cAvg: cmp ? cmp.cAvg : null, cAvgCommon: cmp ? cmp.cAvgCommon : null, costRatio: cmp ? cmp.costRatio : null,
    ceiling: res.ceiling,
    tx: txMetrics(res, S.txLevels || [10, 50, 90], S.reachMin),
  };
  return d;
}

module.exports = {
  DEFAULTS, withDefaults, bandWidths, levelGrid, costsFromTimes, costAtQ, txMetrics,
  analyseProfile, runProfile: analyseProfile, compareProfiles, describeProfile, avgBetween, ratioBetween, supported,
};
