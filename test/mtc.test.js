// MTC = manuscript pipeline only: LOWESS -> isotonic -> monotone cubic t(Q) -> cost over spans.
const test = require('node:test'), assert = require('node:assert');
const M = require('../src/core/mtc');
const prof = (t, m, name = 'p') => ({ name, t, m, s: t.map(() => 0), n: t.map(() => 3) });

test('zero-order release: cost is flat at 1/k for every span (LOWESS keeps straight lines)', () => {
  const t = [0, 10, 20, 30, 40, 50, 60, 70, 80], m = t.map((x) => 0.5 * x);
  const r = M.runProfile(prof(t, m), { dQ: 2 });
  assert.ok(r.table.length > 10);
  for (const row of r.table) { assert.ok(Math.abs(row.c - 2) < 1e-6); assert.ok(row.c_hi - row.c_lo < 1e-6); }
});

test('spans 0.4 to 0.9 in steps of 0.01 give 51 smoothed curves, and cost is their mean with min-max range', () => {
  const t = [0, 5, 15, 30, 60, 120, 240], m = [0, 8, 20, 33, 50, 68, 82];
  const r = M.runProfile(prof(t, m), { dQ: 5, spanStep: 0.01 });
  assert.equal(r.nSpans, 51);
  assert.equal(r.C.length, 51);
  r.table.forEach((row, i) => {
    const col = r.C.map((x) => x[i]).filter(Number.isFinite).sort((a, b) => a - b);
    assert.equal(row.c_lo, col[0]); assert.equal(row.c_hi, col[col.length - 1]);
    assert.ok(row.c_lo <= row.c && row.c <= row.c_hi);
  });
});

test('levels never extrapolate beyond the smoothed curve', () => {
  const t = [0, 10, 20, 30, 60, 90], m = [0, 5, 9, 12, 16, 18.8];
  const r = M.runProfile(prof(t, m), { dQ: 2 });
  assert.ok(Math.max(...r.levels) <= 18.8 + 1e-9);
  assert.ok(r.table.every((x) => Number.isFinite(x.c) && x.c > 0));
});

test('non-monotone means are flagged and made non-decreasing', () => {
  const t = [0, 10, 20, 30, 40, 50], m = [0, 10, 9, 20, 30, 40];
  const r = M.runProfile(prof(t, m), { dQ: 2 });
  assert.ok(r.warnings.some((w) => /decrease/.test(w)));
  assert.ok(Array.from(r.f).every((v, i, a) => i === 0 || v >= a[i - 1] - 1e-9));
});

test('shape comparison, anchors and changes use medians and ranges only', () => {
  const t = [0, 10, 20, 40, 80, 160, 320], a = [0, 12, 22, 38, 58, 78, 90], b = [0, 6, 12, 20, 29, 38, 46];
  const ra = M.runProfile(prof(t, a, 'A'), { dQ: 2 }), rb = M.runProfile(prof(t, b, 'B'), { dQ: 2 });
  const cmp = M.compareProfiles([ra, rb]);
  assert.ok(cmp.commonMid.length > 5);
  const d = M.describeProfile(ra, cmp.perProfile[0]);
  assert.deepEqual(d.tx.levels.map((x) => x.label).slice(0, 3), ['Q10', 'Q50', 'Q90']);
  const ch = d.tx.changes.find((c) => c.from === 'Q10' && c.to === 'Q50');
  assert.ok(ch.ok && ch.ratio.lo <= ch.ratio.median && ch.ratio.median <= ch.ratio.hi);
  assert.ok(!('resolved' in ch.ratio));
});

test('observed-data mode is not available: source is always smooth', () => {
  const t = [0, 10, 20, 30, 60, 90], m = [0, 12, 25, 38, 62, 80];
  const r = M.runProfile({ name: 'x', t, m }, { source: 'raw' });
  assert.ok(!r.raw);
  assert.equal(M.DEFAULTS.dQ, 2);
  assert.equal(M.DEFAULTS.qStart, 1);
  assert.equal(M.DEFAULTS.spanStep, 0.1);
  assert.equal(M.DEFAULTS.robustIter, 0);
});

test('describeProfile works on a short profile', () => {
  const t = [0, 10, 20, 30, 60, 90], m = [0, 12, 25, 38, 62, 80];
  const r = M.runProfile(prof(t, m), {});
  const d = M.describeProfile(r, M.compareProfiles([r]).perProfile[0]);
  assert.ok(d.tx.levels.length >= 1);
});

test('cost at sampling times is computed on the sampling times themselves (no dQ grid)', () => {
  const t = [0, 10, 20, 30, 40, 50, 60, 70, 80], m = t.map((x) => 0.5 * x);
  const a = M.runProfile(prof(t, m), { dQ: 2 }), b = M.runProfile(prof(t, m), { dQ: 7.3, qStart: 0 });
  assert.equal(a.byTime.length, t.length - 1);
  a.byTime.forEach((x, i) => { assert.ok(Math.abs(x.c - 2) < 1e-9, `c(t=${x.t})`); assert.ok(Math.abs(x.q - m[i + 1]) < 1e-6); assert.equal(x.c, b.byTime[i].c); });
});

// ---- v2.1 descriptors (spec 9.1) ----
const LAD_T = [0, 30, 60, 90, 120, 180, 240, 300, 360, 420, 480];
const ladder = (f, scale) => M.runProfile({ name: 'x', t: LAD_T.map((t) => t / (scale || 1)), m: LAD_T.map(f) }, { dQ: 2.5, qStart: 0, spanStep: 0.01, robustIter: 3 });
const desc1 = (r) => M.describeProfile(r, M.compareProfiles([r]).perProfile[0]);
test('zero-order gives a flat cost 1/k and C′ = 1/k', () => {
  const d = desc1(ladder((t) => 100 * t / 480));
  assert.ok(Math.abs(d.cAvg.v - 4.8) < 0.05, `${d.cAvg.v}`);
  assert.ok(Math.abs(d.cAvgCommon.v - 4.8) < 0.05);
  assert.ok(!('label' in d) && !('T' in d) && !('TCR' in d) && !('rule' in d));
});
test('times x8 divides C′ and C′_common by 8', () => {
  const a = desc1(ladder((t) => 100 * Math.sqrt(t / 480))), b = desc1(ladder((t) => 100 * Math.sqrt(t / 480), 8));
  assert.ok(Math.abs(a.cAvg.v / b.cAvg.v - 8) < 1e-3);
  assert.ok(Math.abs(a.cAvgCommon.v / b.cAvgCommon.v - 8) < 1e-3);
});
test('C′ lies between the lowest and highest level cost of its range and equals total time / % released', () => {
  const t = [0, 30, 60, 90, 120, 180, 240, 300, 360, 420, 480], m = [0, 5.98, 12.09, 15.0, 22.09, 26.79, 34.37, 38.16, 43.71, 47.37, 46.92];
  const r = M.runProfile({ name: 'p', t, m }, { spanStep: 0.01, dQ: 2.5, qStart: 0 });
  const d = desc1(r), ix = r.keep.map((k, i) => (k ? i : -1)).filter((i) => i >= 0), a = ix[0], b = ix[ix.length - 1];
  const cs = r.c.slice(a, b + 1);
  assert.ok(d.cAvg.v >= Math.min(...cs) - 1e-9 && d.cAvg.v <= Math.max(...cs) + 1e-9);
  const mean = r.C.map((row) => row.slice(a, b + 1).reduce((x, y) => x + y, 0) / (b - a + 1)).reduce((x, y) => x + y, 0) / r.C.length;
  assert.ok(Math.abs(d.cAvg.v - mean) < 1e-9);
  assert.ok(d.cAvg.from === r.mid[a] && d.cAvg.to === r.mid[b]);
});
test('anchors at 10, 50 and 90 % show "not reached" where the data stop earlier, never extrapolated', () => {
  const d = desc1(ladder((t) => 100 * t / 480));
  const l = d.tx.levels;
  assert.deepEqual(l.slice(0, 3).map((x) => x.label), ['Q10', 'Q50', 'Q90']);
  const cut = desc1(ladder((t) => 30 * Math.sqrt(t / 480)));
  assert.ok(cut.tx.levels.find((x) => x.label === 'Q10').reached);
  assert.ok(!cut.tx.levels.find((x) => x.label === 'Q50').reached && !cut.tx.levels.find((x) => x.label === 'Q90').reached);
});
test('combine = median is honoured and differs from the mean on skewed spans', () => {
  const t = [0, 30, 60, 90, 120, 180, 240, 300, 360, 420, 480], f = (x) => 100 * Math.sqrt(x / 480);
  const a = M.runProfile({ name: 'h', t, m: t.map(f) }, { combine: 'mean', spanStep: 0.01 }), b = M.runProfile({ name: 'h', t, m: t.map(f) }, { combine: 'median', spanStep: 0.01 });
  const da = M.describeProfile(a, M.compareProfiles([a]).perProfile[0]), db = M.describeProfile(b, M.compareProfiles([b]).perProfile[0]);
  assert.ok(Math.abs(da.cAvg.v - db.cAvg.v) > 0.001);
});

test('level grid runs to the top even when Q_start is not a multiple of dQ', () => {
  const g = M.levelGrid(44.5, 2, 1);
  assert.equal(g[g.length - 1], 43);
  assert.equal(M.levelGrid(45, 2, 1).pop(), 45);
  assert.equal(M.levelGrid(44.9, 2.5, 0).pop(), 42.5);
});

test('cost ratio over the common window: flat cost gives 1, and it is unchanged by a time rescale', () => {
  const z = desc1(ladder((t) => 100 * t / 480)), a = desc1(ladder((t) => 100 * Math.sqrt(t / 480))), b = desc1(ladder((t) => 100 * Math.sqrt(t / 480), 8));
  assert.ok(Math.abs(z.costRatio.v - 1) < 0.01);
  assert.ok(Math.abs(a.costRatio.v - b.costRatio.v) < 1e-6);
  assert.ok(a.costRatio.from < a.costRatio.to);
});
test('cost ratios of the infill tablets agree with the spec (common window 6.25 to 16.25 %)', () => {
  const fs = require('fs'); if (!fs.existsSync('/tmp/infill.json')) return;
  const rows = require('/tmp/infill.json').slice(1, 12), t = rows.map((r) => r[0]);
  const S = { robustIter: 0, combine: 'mean', dQ: 2.5, qStart: 0, spanStep: 0.01 };
  const res = [1, 3, 5].map((c, k) => M.runProfile({ name: 'p' + k, t, m: rows.map((r) => r[c]) }, S)), cmp = M.compareProfiles(res);
  [1.093, 1.429, 4.154].forEach((e, i) => assert.ok(Math.abs(cmp.perProfile[i].costRatio.v - e) < 0.002));
});
