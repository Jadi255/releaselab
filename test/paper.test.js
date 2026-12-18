'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/core/paper');
const fx = require('./paper-fixture.json');

test('LOWESS, isotonic and PCHIP agree with statsmodels / sklearn / scipy', () => {
  for (const [name, d] of Object.entries(fx)) {
    for (const [sp, ref] of Object.entries(d.spans)) {
      const lw = P.lowess(d.t, d.m, Number(sp));
      lw.forEach((v, i) => assert.ok(Math.abs(v - ref.lowess[i]) < 1e-6, `${name} span ${sp} lowess[${i}] ${v} vs ${ref.lowess[i]}`));
      const iso = P.isotonic(Array.from(lw));
      iso.forEach((v, i) => assert.ok(Math.abs(v - ref.iso[i]) < 1e-6, `${name} iso`));
      const s = P.smoothOne(d.t, d.m, Number(sp), 3);
      for (const [Q, tq] of Object.entries(ref.tq)) {
        const got = s.tOfQ(Number(Q));
        if (tq === null) assert.ok(Number.isNaN(got), `${name} ${sp} Q=${Q} should be out of range`);
        else assert.ok(Math.abs(got - tq) < 1e-6, `${name} ${sp} t(${Q}) ${got} vs ${tq}`);
      }
    }
  }
});

test('manuscript infill data: cost ratios 6% -> 16% and absolute costs at 14%', () => {
  const M = require('../src/core/mtc');
  const out = {};
  for (const [name, d] of Object.entries(fx)) {
    const r = M.runProfile({ name, t: d.t, m: d.m, s: d.m.map(() => 0), n: 3 }, { dQ: 2, qStart: 1, spanStep: 0.01, robustIter: 3 });
    const c = (Q) => r.table.find((x) => x.q_mid === Q).c;
    out[name] = { ratio: c(16) / c(6), c14: c(14), nSpans: r.nSpans, hasRange: r.table.every((x) => !(x.shown) || x.c_hi >= x.c && x.c >= x.c_lo) };
  }
  assert.ok(out.Acid_50.ratio > 0.95 && out.Acid_50.ratio < 1.2, 'manuscript 1.08');
  assert.ok(out.Acid_75.ratio > 1.3 && out.Acid_75.ratio < 1.55, 'manuscript 1.42');
  assert.ok(out.Acid_100.ratio > 3.7 && out.Acid_100.ratio < 4.5, 'manuscript 4.11');
  assert.ok(Math.abs(out.Acid_50.c14 - 6) < 1.5 && Math.abs(out.Acid_75.c14 - 13) < 2 && Math.abs(out.Acid_100.c14 - 40) < 8, 'manuscript ~6, 13, 40 min/%');
  for (const o of Object.values(out)) { assert.strictEqual(o.nSpans, 51); assert.ok(o.hasRange); }
});

test('manuscript settings are the defaults: six spans, no robustness iterations, 2% levels, mean over spans', () => {
  const M = require('../src/core/mtc');
  const expect = { Acid_50: [1.081, 1.02, 1.17], Acid_75: [1.420, 1.27, 1.56], Acid_100: [4.112, 2.98, 4.85] };
  for (const [name, d] of Object.entries(fx)) {
    const r = M.runProfile({ name, t: d.t, m: d.m }, {});
    assert.strictEqual(r.nSpans, 6);
    const i6 = r.mid.indexOf(6), i16 = r.mid.indexOf(16), rat = r.C.map((row) => row[i16] / row[i6]), x = { v: rat.reduce((a, b) => a + b, 0) / rat.length, lo: Math.min(...rat), hi: Math.max(...rat) }, e = expect[name];
    assert.ok(Math.abs(x.v - e[0]) < 0.0015 && Math.abs(x.lo - e[1]) < 0.006 && Math.abs(x.hi - e[2]) < 0.006, `${name}: ${x.v} (${x.lo}-${x.hi})`);
  }
});
