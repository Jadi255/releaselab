// LabPlot-style fitting extras: statistics, parameter tests, bands, custom model, overrides, weights.
const test = require('node:test'), assert = require('node:assert');
const K = require('../src/core/kinetics');
const t = [0, 5, 10, 20, 30, 45, 60, 90, 120], q = (tt) => 98 * (1 - Math.exp(-0.035 * tt));
const noise = [0, 0.4, -0.5, 0.3, -0.2, 0.5, -0.4, 0.2, -0.1];
const data = { t, y: t.map((x, i) => q(x) + noise[i]), w: t.map(() => 1) };
test('t distribution', () => {
  assert.ok(Math.abs(K.tCrit95(10) - 2.2281) < 1e-3);
  assert.ok(Math.abs(K.tPvalue(2.2281, 10) - 0.05) < 1e-3);
});
test('first-order fit: parameters, statistics and bands', () => {
  const f = K.fitModel('first', data, {});
  assert.ok(f.ok);
  assert.ok(Math.abs(f.params.k1.value - 0.035) < 0.004 && Math.abs(f.params.Qmax.value - 98) < 2);
  for (const k of ['sse', 'mse', 'rms', 'rsd', 'mae', 'bic', 'rmse', 'r2adj']) assert.ok(Number.isFinite(f[k]), k);
  assert.ok(Math.abs(f.rsd - Math.sqrt(f.sse / (f.N - f.p))) < 1e-12);
  const pr = f.params.k1; assert.ok(pr.lo95 < pr.value && pr.value < pr.hi95 && pr.p < 0.001);
  const c = f.curve, mid = 100;
  assert.ok(c.clo[mid] <= c.q[mid] && c.q[mid] <= c.chi[mid]);
  assert.ok(c.plo[mid] <= c.clo[mid] && c.chi[mid] <= c.phi[mid]);
});
test('custom model matches the built-in one; unsafe input is refused', () => {
  const f = K.fitModel('custom', data, { custom: { expr: 'Qm*(1-exp(-k*t))', start: { Qm: 90, k: 0.02 } } });
  assert.ok(f.ok, f.warnings.join(' '));
  const g = K.fitModel('first', data, {});
  assert.ok(Math.abs(f.ssr - g.ssr) / g.ssr < 1e-3);
  for (const bad of ['process.exit()', 'a.b', 'constructor', 'a*t; 1', 'exp(1)(2)', 'x[0]']) {
    assert.equal(K.fitModel('custom', data, { custom: { expr: bad } }).ok, false, bad);
  }
});
test('fixed parameter and bound overrides are honoured; weights change the fit', () => {
  const f = K.fitModel('first', data, { overrides: { first: { Qmax: { fixed: 100 } } } });
  assert.equal(f.params.Qmax.value, 100); assert.equal(f.p, 1);
  const b = K.fitModel('first', data, { overrides: { first: { k1: { hi: 0.01 } } } });
  assert.ok(b.params.k1.value <= 0.01 + 1e-12);
  const u = K.fitModel('first', data, {}), r = K.fitModel('first', data, { weightMode: 'relative' });
  assert.equal(r.weightMode, 'relative'); assert.notEqual(u.ssr, r.ssr);
  assert.equal(r.curve.plo, undefined);   // no prediction band for weighted fits
});

test('data range: release limit and time limit restrict the fitted points; model limits beat the general one', () => {
  const idx = t.map((_, i) => i).filter((i) => t[i] > 0);
  const q60 = K.applyCut(idx, data, { mode: 'q', value: 60 });
  assert.ok(q60.length > 0 && q60.length < idx.length && q60.every((i) => data.y[i] <= 60));
  assert.equal(K.applyCut(idx, data, { mode: 't', value: 30 }).length, idx.filter((i) => t[i] <= 30).length);
  const all = K.fitModel('higuchi', data, {});
  const lim = K.fitModel('higuchi', data, { modelCut: { higuchi: { mode: 'q', value: 60 } } });
  assert.ok(lim.N < all.N && lim.cut.value === 60);
  const both = K.fitModel('higuchi', data, { cut: { mode: 't', value: 90 }, modelCut: { higuchi: { mode: 'q', value: 60 } } });
  assert.equal(both.N, lim.N);            // the model's own limit wins
  const gen = K.fitModel('first', data, { cut: { mode: 't', value: 60 }, modelCut: {} });
  assert.equal(gen.N, idx.filter((i) => t[i] <= 60).length);
  // models fitted to different points are not ranked against each other
  const r = K.fitAll(['first', 'higuchi'], data, { modelCut: { higuchi: { mode: 'q', value: 60 } } });
  assert.ok(r.fits.find((f) => f.id === 'higuchi').group !== 'ranked');
  // Korsmeyer-Peppas keeps its 60% default only when no range options are sent at all
  const kp0 = K.fitModel('kp', data, {}), kp1 = K.fitModel('kp', data, { modelCut: {} });
  assert.ok(kp0.N < kp1.N);
});

test('Peppas-Sahlin reaches the global optimum on the 50% infill tablet', () => {
  const rows = require('fs').existsSync('/tmp/infill.json') ? require('/tmp/infill.json').slice(1, 12) : null;
  if (!rows) return;
  const f = K.fitModel('sahlin', { t: rows.map((r) => r[0]), y: rows.map((r) => r[1]) }, {});
  assert.ok(f.ssr < 10.2, 'ssr ' + f.ssr);
});
