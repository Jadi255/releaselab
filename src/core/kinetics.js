'use strict';
// Kinetic model fitting module, spec section 5, and model-implied MTC, section 6.
const { mulberry32 } = require('./util');

const pos = (x) => (x > 0 ? x : 0);

// ---- Model definitions -----------------------------------------------------------------
// Each model: id, name, params (names), f(t, p) -> Q, optional options.
// `p` is the parameter array in `params` order. Lag (Tlag) is appended by the fitter.

function baker(kt) {
  // solve (3/2)[1-(1-x)^(2/3)] - x = kt for x = Q/100 in [0,1]; g(1) = 0.5
  if (kt <= 0) return 0;
  if (kt >= 0.5) return 100;
  let lo = 0, hi = 1;
  for (let i = 0; i < 80; i++) {
    const x = (lo + hi) / 2;
    const g = 1.5 * (1 - Math.pow(1 - x, 2 / 3)) - x;
    if (g < kt) lo = x; else hi = x;
  }
  return 100 * (lo + hi) / 2;
}

const MODELS = {
  zero: {
    name: 'Zero-order', params: ['k0'],
    f: (t, p) => p[0] * t,
    analyticCost: (Q, p) => 1 / p[0],
  },
  first: {
    name: 'First-order', params: ['k1', 'Qmax'], fixable: { Qmax: 100 },
    f: (t, p) => p[1] * (1 - Math.exp(-p[0] * t)),
    analyticCost: (Q, p) => (Q < p[1] ? 1 / (p[0] * (p[1] - Q)) : Infinity),
  },
  higuchi: {
    name: 'Higuchi', params: ['kH'],
    f: (t, p) => p[0] * Math.sqrt(t),
    analyticCost: (Q, p) => 2 * Q / (p[0] * p[0]),
  },
  hixson: {
    name: 'Hixson–Crowell', params: ['kHC'],
    f: (t, p) => { const u = 1 - p[0] * t; return u <= 0 ? 100 : 100 * (1 - u * u * u); },
    analyticCost: (Q, p) => (Q < 100 ? Math.pow(1 - Q / 100, -2 / 3) / (300 * p[0]) : Infinity),
  },
  kp: {
    name: 'Korsmeyer–Peppas', params: ['kKP', 'n'], maxQ: 60,
    f: (t, p) => p[0] * Math.pow(t, p[1]),
    analyticCost: (Q, p) => (1 / p[1]) * Math.pow(p[0], -1 / p[1]) * Math.pow(Q, 1 / p[1] - 1),
  },
  sahlin: {
    name: 'Peppas–Sahlin', params: ['k1', 'k2', 'm'],
    f: (t, p) => p[0] * Math.pow(t, p[2]) + p[1] * Math.pow(t, 2 * p[2]),
    analyticCost: null, // numerical
  },
  weibull: {
    name: 'Weibull', params: ['tau', 'beta', 'Qmax'], fixable: { Qmax: 100 }, hasTi: true,
    f: (t, p) => p[2] * (1 - Math.exp(-Math.pow(t / p[0], p[1]))),
    analyticCost: (Q, p) => {
      const Qmax = p[2];
      if (Q >= Qmax) return Infinity;
      const u = -Math.log(1 - Q / Qmax);
      return (p[0] / p[1]) * Math.pow(u, 1 / p[1] - 1) / (Qmax - Q);
    },
  },
  baker: {
    name: 'Baker–Lonsdale', params: ['k'],
    f: (t, p) => baker(p[0] * t),
    analyticCost: null,
  },
  hopfenberg: {
    name: 'Hopfenberg', params: ['k', 'n'],
    f: (t, p) => { const u = 1 - p[0] * t; return u <= 0 ? 100 : 100 * (1 - Math.pow(u, p[1])); },
    analyticCost: null,
  },
};


/** Restrict to points up to a release limit (stop at the first point above it) or up to a time limit. */
function applyCut(idxs, data, cut) {
  if (cut.mode === 'q') { const out = []; for (const i of idxs) { if (data.y[i] > cut.value) break; out.push(i); } return out; }
  if (cut.mode === 't') return idxs.filter((i) => data.t[i] <= cut.value);
  return idxs;
}

// ---- Student t (for parameter p-values, confidence intervals and bands) ----------------
function lgamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
  let ser = 1.000000000190015; for (const cj of c) ser += cj / ++y;
  return -t + Math.log(2.5066282746310005 * ser / x);
}
function betacf(a, b, x) {
  const FP = 1e-300; let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FP) d = FP; d = 1 / d; let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d;
    const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break;
  }
  return h;
}
function ibeta(a, b, x) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}
/** Two-sided p-value of a t statistic with df degrees of freedom. */
function tPvalue(t, df) { return df > 0 && Number.isFinite(t) ? ibeta(df / 2, 0.5, df / (df + t * t)) : NaN; }
/** Two-sided 95% critical value of t. */
function tCrit95(df) {
  if (!(df > 0)) return NaN;
  let lo = 0, hi = 1e3;
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; (tPvalue(m, df) > 0.05 ? (lo = m) : (hi = m)); }
  return (lo + hi) / 2;
}

// ---- User-defined model: y = f(t; a, b, ...) --------------------------------------------
const FUNCS = ['exp', 'log', 'ln', 'sqrt', 'pow', 'abs', 'sin', 'cos', 'tan', 'tanh', 'min', 'max', 'erf', 'floor'];
const CONSTS = { pi: 'Math.PI', e: 'Math.E' };
/** Parse and compile an expression in t. Only numbers, t, parameter names, + - * / ^, parentheses, commas and a fixed list of functions are accepted. */
function compileCustom(expr) {
  const src = String(expr || '').trim();
  if (!src) throw new Error('Enter an expression in t, for example Qmax*(1-exp(-k*t)).');
  if (src.length > 300) throw new Error('The expression is too long.');
  const re = /\s+|\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[A-Za-z_]\w*|[-+*/^(),]/y; let m; const toks = [];
  re.lastIndex = 0;
  while (re.lastIndex < src.length) { const at = re.lastIndex; m = re.exec(src); if (!m || m.index !== at) throw new Error(`Unexpected character "${src[at]}" in the expression.`); if (!/^\s+$/.test(m[0])) toks.push(m[0]); }
  const names = [];
  let js = '';
  toks.forEach((tk, i) => {
    if (/^[A-Za-z_]/.test(tk)) {
      const next = toks[i + 1];
      if (next === '(' ) { if (!FUNCS.includes(tk)) throw new Error(`Unknown function "${tk}". Allowed: ${FUNCS.join(', ')}.`); js += tk === 'ln' ? 'M.log' : `M.${tk}`; }
      else if (tk === 't') js += 't';
      else if (CONSTS[tk]) js += CONSTS[tk];
      else { if (!names.includes(tk)) names.push(tk); js += `P[${names.indexOf(tk)}]`; }
    } else js += tk === '^' ? '**' : tk;
  });
  if (!names.length) throw new Error('The expression has no parameters to fit.');
  if (names.length > 6) throw new Error('At most 6 parameters are supported.');
  const M = { exp: Math.exp, log: Math.log, sqrt: Math.sqrt, pow: Math.pow, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, tanh: Math.tanh, min: Math.min, max: Math.max, floor: Math.floor, erf: (x) => { const a = [0.254829592, -0.284496736, 1.421413741, -1.453152027, 1.061405429]; const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); return s * (1 - (((((a[4] * t + a[3]) * t) + a[2]) * t + a[1]) * t + a[0]) * t * Math.exp(-x * x)); } };
  const f = new Function('M', 'return function (t, P) { return ' + js.replace(/\*\*/g, '**') + '; }')(M);
  return { names, f, expr: src };
}

// ---- Bounds and starting points --------------------------------------------------------
function paramSpecs(id, data, opt) {
  const T = data.t[data.t.length - 1];
  const Qm = Math.max(...data.y);
  const r = Math.max(Qm, 1) / Math.max(T, 1e-9);   // mean rate scale (% / min)
  const tmid = data.t[Math.max(1, Math.floor(data.t.length / 2))] || T / 2;
  const spec = {
    zero: [{ n: 'k0', lo: 0, hi: 1e3 * r, s: [1e-2 * r, 1e2 * r] }],
    first: [{ n: 'k1', lo: 1e-9, hi: 1e3 / Math.max(tmid, 1e-9), s: [0.05 / T, 50 / T] },
      { n: 'Qmax', lo: 1, hi: 200, s: [Qm * 0.9, Math.max(Qm * 1.3, 101)] }],
    higuchi: [{ n: 'kH', lo: 0, hi: 1e3 * r * Math.sqrt(T), s: [0.1 * r * Math.sqrt(T), 10 * r * Math.sqrt(T)] }],
    hixson: [{ n: 'kHC', lo: 1e-9, hi: 10 / Math.max(T, 1e-9) * 1.0, s: [0.05 / T, 3 / T] }],
    kp: [{ n: 'kKP', lo: 0, hi: 1e4, s: [0.1, 50] }, { n: 'n', lo: 0.05, hi: 2.5, s: [0.2, 1.2] }],
    sahlin: [{ n: 'k1', lo: -1e3, hi: 1e3, s: [0.1, 20] }, { n: 'k2', lo: -1e3, hi: 1e3, s: [-2, 2] },
      { n: 'm', lo: 0.05, hi: 1, s: [0.2, 0.6] }],
    weibull: [{ n: 'tau', lo: 1e-6, hi: 100 * T, s: [0.1 * tmid, 3 * T] }, { n: 'beta', lo: 0.05, hi: 10, s: [0.4, 2.5] },
      { n: 'Qmax', lo: 1, hi: 200, s: [Qm * 0.9, Math.max(Qm * 1.3, 101)] }],
    baker: [{ n: 'k', lo: 1e-9, hi: 10 / Math.max(T, 1e-9), s: [1e-3 / T, 0.5 / T] }],
    hopfenberg: [{ n: 'k', lo: 1e-9, hi: 10 / Math.max(T, 1e-9), s: [0.05 / T, 3 / T] }, { n: 'n', lo: 0.1, hi: 6, s: [0.5, 3] }],
  }[id];
  return spec.map((x) => ({ ...x }));
}

// ---- Bounded Levenberg-Marquardt -------------------------------------------------------
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let piv = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
    if (Math.abs(M[piv][i]) < 1e-300) return null;
    [M[i], M[piv]] = [M[piv], M[i]];
    for (let r = i + 1; r < n; r++) {
      const f = M[r][i] / M[i][i];
      for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c];
    }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c];
    x[i] = s / M[i][i];
  }
  return x;
}

function invert(A) {
  const n = A.length;
  const cols = [];
  for (let i = 0; i < n; i++) {
    const e = new Array(n).fill(0); e[i] = 1;
    const x = solveLinear(A, e);
    if (!x) return null;
    cols.push(x);
  }
  return A.map((_, i) => cols.map((c) => c[i]));
}

function residuals(fn, p, t, y, sw) {
  const r = new Array(t.length);
  for (let i = 0; i < t.length; i++) {
    const q = fn(t[i], p);
    r[i] = Number.isFinite(q) ? (y[i] - q) * sw[i] : 1e6;
  }
  return r;
}
const sumsq = (r) => { let s = 0; for (const x of r) s += x * x; return s; };

function jacobian(fn, p, t, y, sw, lo, hi) {
  const m = p.length, n = t.length;
  const J = Array.from({ length: n }, () => new Array(m).fill(0));
  const r0 = residuals(fn, p, t, y, sw);
  for (let j = 0; j < m; j++) {
    const step = Math.max(1e-7 * Math.abs(p[j]), 1e-10);
    const q = p.slice();
    let h = step;
    if (q[j] + h > hi[j]) h = -step;           // keep inside bounds
    q[j] += h;
    const r1 = residuals(fn, q, t, y, sw);
    for (let i = 0; i < n; i++) J[i][j] = (r1[i] - r0[i]) / h;   // d(residual)/dp
  }
  return { J, r0 };
}

function lm(fn, p0, t, y, sw, lo, hi, maxIter = 200) {
  let p = p0.map((v, i) => Math.min(hi[i], Math.max(lo[i], v)));
  let r = residuals(fn, p, t, y, sw), c = sumsq(r), lambda = 1e-2;
  for (let it = 0; it < maxIter; it++) {
    const { J } = jacobian(fn, p, t, y, sw, lo, hi);
    const m = p.length;
    const JTJ = Array.from({ length: m }, () => new Array(m).fill(0));
    const g = new Array(m).fill(0);
    for (let i = 0; i < t.length; i++) for (let a = 0; a < m; a++) {
      g[a] += J[i][a] * r[i];
      for (let b = 0; b < m; b++) JTJ[a][b] += J[i][a] * J[i][b];
    }
    // variables pinned on a bound whose gradient pushes outward stay fixed
    const active = p.map((v, a) => (v <= lo[a] && g[a] > 0) || (v >= hi[a] && g[a] < 0));
    let improved = false;
    for (let tries = 0; tries < 12; tries++) {
      const A = JTJ.map((row, a) => row.map((v, b) => (a === b ? v + lambda * (v || 1) : v)));
      const rhs = g.map((v) => -v);
      for (let a = 0; a < m; a++) if (active[a]) { for (let b = 0; b < m; b++) { A[a][b] = a === b ? 1 : 0; A[b][a] = a === b ? 1 : 0; } rhs[a] = 0; }
      const dx = solveLinear(A, rhs);
      if (!dx) { lambda *= 10; continue; }
      const pn = p.map((v, a) => Math.min(hi[a], Math.max(lo[a], v + dx[a])));
      const rn = residuals(fn, pn, t, y, sw), cn = sumsq(rn);
      if (cn < c) {
        const rel = (c - cn) / Math.max(c, 1e-300);
        p = pn; r = rn; c = cn; lambda = Math.max(lambda / 5, 1e-12); improved = true;
        if (rel < 1e-13) return { p, ssr: c };
        break;
      }
      lambda *= 8;
    }
    if (!improved) break;
  }
  return { p, ssr: c };
}

// ---- Fit a single model ----------------------------------------------------------------
/**
 * @param {string} id  model id
 * @param {{t:number[], y:number[], w?:number[]}} data  t[0]=0 and y[0]=0 are dropped
 * @param {{weighted?:boolean, lag?:boolean, fixQmax?:boolean, starts?:number, seed?:number}} opt
 */
function fitModel(id, data, opt = {}) {
  let M = MODELS[id];
  let customSpecs = null;
  if (id === 'custom') {
    let cm;
    try { cm = compileCustom(opt.custom && opt.custom.expr); } catch (e) { return { id, name: 'Custom', ok: false, N: 0, p: 0, params: {}, warnings: [e.message] }; }
    M = { name: `Custom: ${cm.expr}`, params: cm.names, f: (t, p) => cm.f(t, p), analyticCost: null };
    const st = (opt.custom && opt.custom.start) || {};
    customSpecs = cm.names.map((n) => { const v = Number(st[n]); const a = Number.isFinite(v) && v !== 0 ? v : 1; return { n, lo: -1e12, hi: 1e12, s: a > 0 ? [a / 3, a * 3] : [a * 3, a / 3], start: Number.isFinite(v) ? v : undefined }; });
  }
  const starts = opt.starts || 24;
  // drop t = 0; KP only uses Q <= 60% and t > 0
  let idxs = [];
  for (let i = 0; i < data.t.length; i++) if (data.t[i] > 0) idxs.push(i);
  // data range: a model-specific limit wins over the general one; the model's built-in default (Korsmeyer–Peppas, 60%) only applies when the caller sends neither
  const mc = opt.modelCut || {};
  const cut = mc[id] || opt.cut || (M.maxQ && !opt.modelCut ? { mode: 'q', value: M.maxQ } : null);
  if (cut && Number.isFinite(cut.value)) idxs = applyCut(idxs, data, cut);
  const t = idxs.map((i) => data.t[i]), y = idxs.map((i) => data.y[i]);
  const wm = opt.weightMode || (opt.weighted ? 'sd' : 'none');
  const sw = idxs.map((i) => (wm === 'sd' && data.w ? 1 / data.w[i] : wm === 'relative' ? 1 / Math.max(Math.abs(data.y[i]), 1e-6) : 1));

  const specs = customSpecs || paramSpecs(id, { t: data.t, y: data.y }, opt);
  // user overrides per parameter: start, lower, upper, fixed value (blank = automatic)
  const ov = (opt.overrides && opt.overrides[id]) || {};
  for (const sp of specs) {
    const o = ov[sp.n]; if (!o) continue;
    if (Number.isFinite(o.lo)) sp.lo = o.lo;
    if (Number.isFinite(o.hi)) sp.hi = o.hi;
    if (Number.isFinite(o.start)) sp.start = o.start;
  }
  let names = specs.map((s) => s.n);
  // fixed parameters
  const fixed = {};
  if (opt.fixQmax && M.fixable && M.fixable.Qmax) fixed.Qmax = M.fixable.Qmax;
  for (const sp of specs) { const o = ov[sp.n]; if (o && Number.isFinite(o.fixed)) fixed[sp.n] = o.fixed; }
  let freeSpecs = specs.filter((s) => !(s.n in fixed));
  const useLag = (opt.lag && !M.hasTi) || false;
  const useTi = !!(opt.lag && M.hasTi);
  if (useLag) freeSpecs.push({ n: 'Tlag', lo: 0, hi: Math.max(t[0] * 0.999, 1e-9), s: [0, Math.max(t[0] * 0.9, 1e-9)] });
  if (useTi) freeSpecs.push({ n: 'Ti', lo: 0, hi: Math.max(t[0] * 0.999, 1e-9), s: [0, Math.max(t[0] * 0.9, 1e-9)] });
  const nFree = freeSpecs.length;
  const N = t.length;
  const result = { id, name: M.name, N, p: nFree, params: {}, warnings: [], used: { lag: useLag || useTi, fixQmax: !!fixed.Qmax } };
  if (N < nFree) { result.ok = false; result.warnings.push(`Only ${N} points for ${nFree} parameters.`); return result; }

  const full = (q) => {
    const p = [];
    let k = 0;
    for (const nm of names) p.push(nm in fixed ? fixed[nm] : q[k++]);
    const lagVal = (useLag || useTi) ? q[k] : 0;
    return { p, lag: lagVal };
  };
  const fn = (tt, q) => {
    const { p, lag } = full(q);
    const te = Math.max(tt - lag, 0);
    return M.f(te, p);
  };
  const lo = freeSpecs.map((s) => s.lo), hi = freeSpecs.map((s) => s.hi);
  const rng = mulberry32(opt.seed === undefined ? 11 : opt.seed);
  const startPoint = (k) => freeSpecs.map((s) => {
    if (k === 0 && Number.isFinite(s.start)) return s.start;
    const [a, b] = s.s;
    if (k === 0) return Math.sqrt(Math.max(a, 1e-12) * Math.max(b, 1e-12)) * (a < 0 ? 0 : 1) + (a < 0 ? (a + b) / 2 : 0);
    if (a > 0 && b / a > 20) return Math.exp(Math.log(a) + rng() * (Math.log(b) - Math.log(a)));
    return a + rng() * (b - a);
  });
  let best = null;
  const nStarts = opt.starts || (nFree >= 3 ? 100 : starts);
  for (let k = 0; k < nStarts; k++) {
    let r;
    try { r = lm(fn, startPoint(k), t, y, sw, lo, hi, opt.maxIter || 200); } catch (e) { continue; }
    if (Number.isFinite(r.ssr) && (!best || r.ssr < best.ssr)) best = r;
  }
  if (!best) { result.ok = false; result.warnings.push('Fit failed from all starting points.'); return result; }

  const q = best.p;
  const { p: pfull, lag } = full(q);
  const ssr = best.ssr;
  // weighted R2: weighted mean and weighted total sum of squares
  const wts = sw.map((v) => v * v);
  const sumW = wts.reduce((a, b) => a + b, 0);
  const ybar = y.reduce((a, v, i) => a + v * wts[i], 0) / sumW;
  const sst = y.reduce((a, v, i) => a + wts[i] * (v - ybar) * (v - ybar), 0);
  const r2 = 1 - ssr / sst;
  const r2adj = 1 - (1 - r2) * (N - 1) / Math.max(N - nFree, 1e-9);
  const rmse = Math.sqrt(ssr / N);
  const aic = N * Math.log(Math.max(ssr, 1e-300) / N) + 2 * nFree;
  const aicc = N - nFree - 1 > 0 ? aic + 2 * nFree * (nFree + 1) / (N - nFree - 1) : NaN;
  const msc = Math.log(sst / Math.max(ssr, 1e-300)) - 2 * nFree / N;
  const bic = N * Math.log(Math.max(ssr, 1e-300) / N) + nFree * Math.log(N);
  const dfree = N - nFree;
  const mse = ssr / N, rms = dfree > 0 ? ssr / dfree : NaN;

  // parameter standard errors from the Jacobian at the optimum
  const { J, r0 } = jacobian(fn, q, t, y, sw, lo, hi);
  const JTJ = Array.from({ length: nFree }, () => new Array(nFree).fill(0));
  for (let i = 0; i < N; i++) for (let a = 0; a < nFree; a++) for (let b = 0; b < nFree; b++) JTJ[a][b] += J[i][a] * J[i][b];
  const inv = N > nFree ? invert(JTJ) : null;
  const s2 = ssr / Math.max(N - nFree, 1);
  const se = freeSpecs.map((_, a) => (inv && inv[a][a] > 0 ? Math.sqrt(s2 * inv[a][a]) : NaN));
  const onBound = freeSpecs.map((s, a) => Math.abs(q[a] - s.lo) <= 1e-9 * Math.max(1, Math.abs(s.lo)) || Math.abs(q[a] - s.hi) <= 1e-9 * Math.max(1, Math.abs(s.hi)));

  // residual diagnostics (in the weighted metric)
  const e = r0;
  let num = 0, den = 0, ac = 0;
  for (let i = 0; i < N; i++) { den += e[i] * e[i]; if (i > 0) { num += (e[i] - e[i - 1]) ** 2; ac += e[i] * e[i - 1]; } }
  const dw = den > 0 ? num / den : NaN, lag1 = den > 0 ? ac / den : NaN;

  freeSpecs.forEach((s, a) => {
    const tval = se[a] > 0 ? q[a] / se[a] : NaN, tc = tCrit95(dfree);
    result.params[s.n] = { value: q[a], se: se[a], t: tval, p: tPvalue(tval, dfree), lo95: q[a] - tc * se[a], hi95: q[a] + tc * se[a], onBound: onBound[a] };
    if (onBound[a]) result.warnings.push(`${s.n} sits on its bound.`);
  });
  for (const k in fixed) result.params[k] = { value: fixed[k], se: 0, fixed: true };
  if (Math.abs(lag1) > 0.5) result.warnings.push(`Residuals are autocorrelated (lag-1 r = ${lag1.toFixed(2)}): AIC assumes independent errors.`);
  const resUnw = e.map((v, i) => v / sw[i]);
  Object.assign(result, { ok: true, cut: cut && Number.isFinite(cut.value) ? cut : null, ssr, sse: ssr, mse, rms, rsd: Math.sqrt(rms), mae: resUnw.reduce((a, v) => a + Math.abs(v), 0) / N, bic, weightMode: wm, r2, r2adj, rmse, aic, aicc, msc, dw, lag1, pvec: pfull, lagValue: lag,
    fitted: t.map((tt) => fn(tt, q)), tFit: t, yFit: y, residuals: e.map((v, i) => v / sw[i]) });
  const Tend = Math.max(...data.t);
  result.curve = { t: [], q: [] };
  // delta-method 95% confidence band of the fitted curve (and prediction band for unweighted fits)
  const tcb = tCrit95(dfree), canBand = !!(inv && tcb > 0);
  if (canBand) { result.curve.clo = []; result.curve.chi = []; if (wm === 'none') { result.curve.plo = []; result.curve.phi = []; } }
  for (let i = 0; i <= 200; i++) {
    const tt = (Tend * i) / 200; const v = fn(tt, q); result.curve.t.push(tt); result.curve.q.push(Number.isFinite(v) ? v : null);
    if (canBand) {
      let ok = Number.isFinite(v); const g = [];
      for (let a = 0; a < nFree && ok; a++) { const h = Math.max(1e-6 * Math.abs(q[a]), 1e-9), qq = q.slice(); qq[a] += h; const v2 = fn(tt, qq); if (!Number.isFinite(v2)) { ok = false; break; } g.push((v2 - v) / h); }
      let varf = 0;
      if (ok) for (let a = 0; a < nFree; a++) for (let b = 0; b < nFree; b++) varf += g[a] * inv[a][b] * g[b];
      const sef = ok && varf > 0 ? Math.sqrt(s2 * varf) : NaN;
      result.curve.clo.push(Number.isFinite(sef) ? v - tcb * sef : null); result.curve.chi.push(Number.isFinite(sef) ? v + tcb * sef : null);
      if (wm === 'none') { const sp = Number.isFinite(sef) ? Math.sqrt(sef * sef + s2) : NaN; result.curve.plo.push(Number.isFinite(sp) ? v - tcb * sp : null); result.curve.phi.push(Number.isFinite(sp) ? v + tcb * sp : null); }
    }
  }
  Object.defineProperty(result, '_M', { value: M, enumerable: false });
  return result;
}

/** Fit a list of models and rank them (spec 5.3). */
function fitAll(ids, data, opt = {}) {
  const fits = ids.map((id) => fitModel(id, data, opt));
  const ok = fits.filter((f) => f.ok);
  // AIC/AICc comparison is only valid between fits to the same points with the same weights
  const comparable = ok.filter((f) => f.N === Math.max(...ok.map((g) => g.N)) && Number.isFinite(f.aicc));
  const minA = comparable.length ? Math.min(...comparable.map((f) => f.aicc)) : NaN;
  const den = comparable.reduce((a, f) => a + Math.exp(-(f.aicc - minA) / 2), 0);
  for (const f of ok) {
    if (comparable.includes(f)) { f.dAICc = f.aicc - minA; f.weight = Math.exp(-f.dAICc / 2) / den; f.group = 'ranked'; }
    else f.group = Number.isFinite(f.aicc) ? 'different points (not comparable)' : 'too many parameters for N';
  }
  const ranked = comparable.sort((a, b) => a.aicc - b.aicc);
  return { fits, ranked, undefinedGroup: ok.filter((f) => !comparable.includes(f)),
    notes: [
      'AIC assumes independent errors; time-series dissolution residuals are not independent.',
      'Rankings cover only the models supplied. Ranking says which supplied model describes these points best, not what governs release.',
      'Models with different assumptions often fit almost equally well. A small ΔAICc is not a decision.',
    ] };
}

// ---- Model-implied MTC (section 6) ------------------------------------------------------
/** Cost curve of a fitted model against Q. Returns {Q:[], c:[]}; Tlag drops out. */
function modelCostCurve(fit, Qlo, Qhi, nPts = 120) {
  const M = fit._M || MODELS[fit.id];
  const p = fit.pvec;
  const Q = [], c = [];
  if (M.analyticCost) {
    for (let i = 0; i <= nPts; i++) {
      const q = Qlo + (Qhi - Qlo) * i / nPts;
      const v = M.analyticCost(q, p);
      if (Number.isFinite(v) && v > 0) { Q.push(q); c.push(v); }
    }
    return { Q, c, analytic: true };
  }
  // numerical: c = 1/(dQ/dt) on a dense time grid, evaluated against Q
  const T = Math.max(...fit.tFit) * 1.5;
  const n = 4000;
  const tt = [], qq = [];
  for (let i = 1; i <= n; i++) { const t = (T * i) / n; tt.push(t); qq.push(M.f(t, p)); }
  for (let i = 1; i < n - 1; i++) {
    const dq = (qq[i + 1] - qq[i - 1]) / (tt[i + 1] - tt[i - 1]);
    if (dq > 0 && qq[i] >= Qlo && qq[i] <= Qhi && Number.isFinite(qq[i])) { Q.push(qq[i]); c.push(1 / dq); }
  }
  return { Q, c, analytic: false };
}

module.exports = { applyCut, compileCustom, tCrit95, tPvalue, MODELS, fitModel, fitAll, modelCostCurve, paramSpecs };
