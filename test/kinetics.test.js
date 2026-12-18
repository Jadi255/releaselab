const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../src/core/kinetics');
const t = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240];
const mk = (f) => ({ t, y: t.map((x) => (x === 0 ? 0 : f(x))) });
const bakerQ = (kt) => { let lo = 0, hi = 1; for (let i = 0; i < 80; i++) { const q = (lo + hi) / 2; if (1.5 * (1 - Math.pow(1 - q, 2 / 3)) - q < kt) lo = q; else hi = q; } return 100 * (lo + hi) / 2; };
const cases = {
  zero: [mk((x) => 0.35 * x), { k0: 0.35 }],
  first: [mk((x) => 95 * (1 - Math.exp(-0.02 * x))), { k1: 0.02, Qmax: 95 }],
  higuchi: [mk((x) => 6 * Math.sqrt(x)), { kH: 6 }],
  hixson: [mk((x) => 100 * (1 - Math.pow(1 - 0.004 * x, 3))), { kHC: 0.004 }],
  kp: [mk((x) => 4 * Math.pow(x, 0.55)), { kKP: 4, n: 0.55 }],
  sahlin: [mk((x) => 3 * Math.pow(x, 0.5) + 0.01 * x), { k1: 3, k2: 0.01, m: 0.5 }],
  weibull: [mk((x) => 100 * (1 - Math.exp(-Math.pow(x / 40, 0.8)))), { tau: 40, beta: 0.8, Qmax: 100 }],
  baker: [mk((x) => bakerQ(0.002 * x)), { k: 0.002 }],
  hopfenberg: [mk((x) => 100 * (1 - Math.pow(1 - 0.003 * x, 1.5))), { k: 0.003, n: 1.5 }],
};
for (const [id, [data, truth]] of Object.entries(cases)) {
  test(`recovers ${id} parameters from noise-free data`, () => {
    const r = K.fitModel(id, data, {});
    assert.ok(r.ok);
    for (const [k, v] of Object.entries(truth)) assert.ok(Math.abs(r.params[k].value - v) <= 1e-3 * Math.abs(v) + 1e-6, `${k}=${r.params[k].value} vs ${v}`);
  });
}
test('lag option recovers Tlag (bounded below the first sampling time, as in DDSolver)', () => {
  const tt = [0, 10, 15, 20, 30, 45, 60, 90, 120];
  const r = K.fitModel('zero', { t: tt, y: tt.map((x) => 0.4 * Math.max(x - 7, 0)) }, { lag: true });
  assert.ok(Math.abs(r.params.Tlag.value - 7) < 0.05 && Math.abs(r.params.k0.value - 0.4) < 1e-3, JSON.stringify(r.params));
});
test('Higuchi data: Higuchi ranks first, KP (too few points under 60%) is not ranked', () => {
  const tt = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const out = K.fitAll(['zero', 'first', 'higuchi', 'hixson', 'kp'], { t: tt, y: tt.map((x) => 10 * Math.sqrt(x)) }, {});
  assert.equal(out.ranked[0].id, 'higuchi');
  assert.ok(!out.ranked.some((f) => f.id === 'kp'));
});
test('analytic model cost equals 1/(dQ/dt) numerically', () => {
  for (const [id, [data]] of Object.entries(cases)) {
    if (!K.MODELS[id].analyticCost) continue;
    const f = K.fitModel(id, data, {}); const M = K.MODELS[id], p = f.pvec;
    for (const tt of [20, 60, 120]) {
      const q = M.f(tt, p); if (q > 90) continue;
      const e = 1e-4 * tt, dq = (M.f(tt + e, p) - M.f(tt - e, p)) / (2 * e);
      assert.ok(Math.abs(M.analyticCost(q, p) - 1 / dq) <= 1e-3 / dq, `${id} t=${tt}`);
    }
  }
});
test('AICc undefined when N - p - 1 <= 0 (not ranked)', () => {
  const out = K.fitAll(['sahlin', 'zero'], { t: [0, 10, 20, 30], y: [0, 5, 9, 12] }, {});
  const s = out.fits.find((f) => f.id === 'sahlin');
  assert.ok(!Number.isFinite(s.aicc)); assert.ok(!out.ranked.some((f) => f.id === 'sahlin'));
});
