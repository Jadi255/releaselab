'use strict';
// Step 3 of the spec: smoothest monotone curve inside the SD band.
//
// The spec states the QP in f-space. Here it is solved in slope space,
// v[k] = f[k] - f[k-1] (k = 1..K), an exact change of variables:
//   f[k]                      = sum_{i<=k} v[i]        (f[0] = 0 built in)
//   f[k+1] >= f[k]          <=> v[k+1] >= 0            (simple bounds)
//   f[k-1] - 2 f[k] + f[k+1]  = v[k+1] - v[k]
// so the objective is sum_{k=1..K-1} (v[k+1]-v[k])^2, identical to the spec.
// The Hessian is singular along v = const, so a tiny ridge is added (RIDGE).
//
// Solver: Goldfarb-Idnani dual active set (npm `quadprog`), which converges to the
// exact optimum. (Interior-point / ADMM solvers stall on this problem because the
// optimal objective is ~1e-3 against a penalty of 1e5; see test/ for the comparison.)
//
// Speed: plateau profiles have hundreds of v[k] = 0 constraints, which the dual
// active set adds one at a time. For resamples we therefore warm-start: fix the base
// solution's zero-slope points, solve the reduced QP, then verify the KKT multipliers
// of the fixed points and fall back to the full solve if the guess was wrong.
const { solveQP } = require('quadprog');
const dpofa = require('quadprog/lib/dpofa');
const dpori = require('quadprog/lib/dpori');

const RIDGE = 1e-9;
const LAM = 1e3; // spec 1.1: moderate slack penalty, used only by the fallback
const KKT_TOL = 1e-7;

function gcdFloat(a, b) {
  a = Math.round(a * 1e6); b = Math.round(b * 1e6);
  while (b) { [a, b] = [b, a % b]; }
  return a / 1e6;
}

/** Step 2: fine grid step; every observed time must be a multiple of h. */
function chooseGrid(t, hSetting = 0.5, maxK = 900) {
  let g = 0;
  for (let j = 1; j < t.length; j++) g = gcdFloat(g, t[j]);
  if (g <= 0) throw new Error('Times must be positive and ascending.');
  const T = t[t.length - 1];
  let m = Math.max(1, Math.ceil(g / hSetting - 1e-9)); // h = g/m <= hSetting
  let warning = null;
  if (T * m / g > maxK) {
    const mMax = Math.max(1, Math.floor(maxK * g / T));
    if (mMax < m) {
      warning = `Fine grid coarsened from h=${(g / m).toPrecision(3)} to h=${(g / mMax).toPrecision(3)} min `
        + `(limit ${maxK} grid points) to keep the QP tractable.`;
      m = mMax;
    }
  }
  const h = g / m;
  return { h, K: Math.round(T / h), warning };
}

class SmoothProblem {
  /**
   * @param {number[]} t  observed times (t[0] = 0)
   * @param {number[]} w  band half-widths (index 0 unused)
   * @param {{h:number,K:number,qcap?:number}} o
   */
  constructor(t, w, o) {
    this.t = t; this.w = w; this.h = o.h; this.K = o.K; this.qcap = o.qcap || 0;
    this.J = t.length - 1;
    this.idx = new Array(this.J + 1);
    for (let j = 1; j <= this.J; j++) this.idx[j] = Math.round(t[j] / this.h);
    this.tg = new Float64Array(this.K + 1);
    for (let k = 0; k <= this.K; k++) this.tg[k] = k * this.h;
  }

  /** @returns {{tg,f,sigma,status,zero:Uint8Array,warm:boolean}} */
  solve(m, warmZero) {
    if (warmZero && !this.qcap) {
      let Z = Uint8Array.from(warmZero);
      let slack = false;
      for (let round = 0; round < 8; round++) {
        let r = this._solveReduced(m, Z, slack);
        if (r && r.infeasible && !slack) { slack = true; r = this._solveReduced(m, Z, true); }
        if (!r || r.infeasible) break;               // degenerate: go cold
        if (r.violators === null) { r.rounds = round + 1; return r; }
        for (const k of r.violators) Z[k] = 0;       // free points that want to leave zero
      }
    }
    return this._solveFull(m);
  }

  // ---- full solve (cold) ---------------------------------------------------------
  _solveFull(m) {
    let r = this._qpFull(m, false);
    if (!r.ok) r = this._qpFull(m, true);
    if (!r.ok) throw new Error('QP failed: ' + r.message);
    return this._pack(r.x, r.slack, r.slack ? 'slack' : 'optimal', false);
  }

  _qpFull(m, withSlack) {
    const { K, J, idx, w } = this;
    const nv = K + (withSlack ? J : 0);
    const key = withSlack ? 'S' : 'N';
    this._cache = this._cache || {};
    let cache = this._cache[key];
    const first = !cache;
    if (first) {
      // D, A and the bound structure do not depend on the data: build once per profile.
      const D = mat(nv + 1, nv + 1);
      for (let k = 1; k < K; k++) {
        D[k][k] += 2; D[k + 1][k + 1] += 2; D[k][k + 1] -= 2; D[k + 1][k] -= 2;
      }
      for (let i = 1; i <= nv; i++) D[i][i] += RIDGE * 2;
      const cols = [];
      for (let k = 1; k <= K; k++) cols.push((c) => { c[k] = 1; });
      if (withSlack) for (let j = 1; j <= J; j++) cols.push((c) => { c[K + j] = 1; });
      for (let j = 1; j <= J; j++) {
        const ij = idx[j];
        cols.push((c) => { for (let i = 1; i <= ij; i++) c[i] = -1; if (withSlack) c[K + j] = 1; });
        cols.push((c) => { for (let i = 1; i <= ij; i++) c[i] = 1; if (withSlack) c[K + j] = 1; });
      }
      if (this.qcap) cols.push((c) => { for (let i = 1; i <= K; i++) c[i] = -1; });
      const nq = cols.length;
      const A = mat(nv + 1, nq + 1);
      const col = new Float64Array(nv + 1);
      cols.forEach((fn, q) => {
        col.fill(0); fn(col);
        for (let i = 1; i <= nv; i++) A[i][q + 1] = col[i];
      });
      // Pristine inverse Cholesky factor R^-1 (D = R'R). quadprog reuses the matrix it is
      // given as its working J matrix and rotates it in place, so each call gets a copy.
      const Rinv = D.map((r) => r.slice());
      const info = [];
      dpofa(Rinv, nv, nv, info);
      if (info[1] !== 0) return { ok: false, message: 'matrix D in quadratic function is not positive definite!' };
      dpori(Rinv, nv, nv);
      for (let jj = 1; jj <= nv; jj++) for (let ii = jj + 1; ii <= nv; ii++) Rinv[ii][jj] = 0;
      cache = this._cache[key] = { Rinv, A, nq };
    }
    const { A, nq } = cache;
    const bvec = new Float64Array(nq + 1);
    let q = (withSlack ? K + J : K);            // first band row (1-indexed offset q+1)
    for (let j = 1; j <= J; j++) {
      bvec[++q] = -(m[j] + w[j]);
      bvec[++q] = m[j] - w[j];
    }
    if (this.qcap) bvec[++q] = -this.qcap;
    const dvec = new Float64Array(nv + 1);
    if (withSlack) for (let j = 1; j <= J; j++) dvec[K + j] = -LAM;

    const W = cache.Rinv.map((r) => r.slice());
    const res = solveQP(W, dvec, A, bvec, 0, [0, 1]);
    if (res.message && res.message.length) return { ok: false, message: res.message };
    const v = new Float64Array(K + 1);
    for (let k = 1; k <= K; k++) v[k] = res.solution[k];
    let slack = null;
    if (withSlack) { slack = new Array(J); for (let j = 1; j <= J; j++) slack[j - 1] = Math.max(0, res.solution[K + j]); }
    return { ok: true, x: v, slack };
  }

  // ---- warm-started reduced solve ------------------------------------------------
  // Returns null when the warm guess is wrong or the reduced problem is infeasible.
  _solveReduced(m, zeroMask, withSlack = false) {
    const { K, J, idx, w } = this;
    const free = [];                         // free[i] = grid index k (1..K)
    const pos = new Int32Array(K + 2).fill(-1);
    for (let k = 1; k <= K; k++) if (!zeroMask[k]) { pos[k] = free.length + 1; free.push(k); }
    const nf = free.length;
    if (nf === 0 || nf === K) return null;
    const nv = nf + (withSlack ? J : 0);
    const D = mat(nv + 1, nv + 1);
    for (let k = 1; k < K; k++) {
      const a = pos[k], b = pos[k + 1];
      if (a > 0) D[a][a] += 2;
      if (b > 0) D[b][b] += 2;
      if (a > 0 && b > 0) { D[a][b] -= 2; D[b][a] -= 2; }
    }
    for (let i = 1; i <= nv; i++) D[i][i] += RIDGE * 2;
    const dvec = new Float64Array(nv + 1);
    if (withSlack) for (let j = 1; j <= J; j++) dvec[nf + j] = -LAM;

    // constraints: v_free >= 0 (nf), [sigma >= 0 (J)], band rows (2J)
    const nsig = withSlack ? J : 0;
    const base0 = nf + nsig;                 // band rows start after bounds
    const nq = base0 + 2 * J;
    const A = mat(nv + 1, nq + 1);
    const bvec = new Float64Array(nq + 1);
    for (let i = 1; i <= nf; i++) A[i][i] = 1;
    if (withSlack) for (let j = 1; j <= J; j++) A[nf + j][nf + j] = 1;
    for (let j = 1; j <= J; j++) {
      const qU = base0 + 2 * j - 1, qL = base0 + 2 * j;
      for (let i = 1; i <= nf; i++) {
        if (free[i - 1] <= idx[j]) { A[i][qU] = -1; A[i][qL] = 1; }
      }
      if (withSlack) { A[nf + j][qU] = 1; A[nf + j][qL] = 1; }
      bvec[qU] = -(m[j] + w[j]);
      bvec[qL] = m[j] - w[j];
    }
    const res = solveQP(D, dvec, A, bvec, 0);
    if (res.message && res.message.length) return { infeasible: true };

    const v = new Float64Array(K + 1);
    for (let i = 1; i <= nf; i++) v[free[i - 1]] = res.solution[i];

    // KKT check on the fixed (zero) points: multiplier mu_k = (D v)_k - sum_j lam_j A_kj >= 0
    const lam = res.Lagrangian;
    // band multiplier contribution at grid index k: sum over j with idx[j] >= k of (lo - up)
    const bandAt = new Float64Array(K + 2);
    for (let j = 1; j <= J; j++) {
      const lu = lam[base0 + 2 * j - 1] || 0, ll = lam[base0 + 2 * j] || 0;
      bandAt[idx[j]] += (ll - lu);
    }
    for (let k = K - 1; k >= 1; k--) bandAt[k] += bandAt[k + 1];
    const violators = [];
    for (let k = 1; k <= K; k++) {
      if (!zeroMask[k]) continue;
      let dv = 0;
      if (k > 1) dv += -2 * v[k - 1];
      if (k < K) dv += -2 * v[k + 1];
      const mu = dv - bandAt[k];
      if (mu < -KKT_TOL) violators.push(k); // wants to leave zero: guess wrong
    }
    let slackArr = null;
    if (withSlack) { slackArr = new Array(J); for (let j = 1; j <= J; j++) slackArr[j - 1] = Math.max(0, res.solution[nf + j]); }
    const out = this._pack(v, slackArr, withSlack ? 'slack' : 'optimal', true);
    out.violators = violators.length ? violators : null;
    return out;
  }

  _pack(v, slackArr, status, warm) {
    const { K, J } = this;
    const f = new Float64Array(K + 1);
    const zero = new Uint8Array(K + 2);
    for (let k = 1; k <= K; k++) {
      const vk = v[k] > 1e-10 ? v[k] : 0;
      if (vk === 0) zero[k] = 1;
      f[k] = f[k - 1] + vk;                  // cumulative max by construction
    }
    const sigma = slackArr || new Array(J).fill(0);
    return { tg: this.tg, f, sigma, status, zero, warm };
  }
}

function mat(r, c) {
  const a = new Array(r);
  for (let i = 0; i < r; i++) a[i] = new Float64Array(c);
  return a;
}

/** Convenience one-shot version. */
function smoothMonotone(t, m, w, o) {
  return new SmoothProblem(t, w, o).solve(m);
}

module.exports = { SmoothProblem, smoothMonotone, chooseGrid, RIDGE };
