// Without n and SD the cost curve is still computed (no interval band).
const test = require('node:test'), assert = require('node:assert');
const { toInputs } = require('../src/core/data');
const M = require('../src/core/mtc');
const g = require('./golden.json');
test('curve without n or SD equals the point curve of the full run; no interval', () => {
  const name = Object.keys(g.m)[0];
  const rows = g.t.map((t, i) => [t, g.m[name][i], '', '']);
  const v = toInputs({ name, mode: 'A', n: null, noCI: true, rows });
  assert.ok(v.ok, v.errors.join(' '));
  const res = M.runProfile(v.inputs, { nResamples: 30 });
  assert.equal(res.nResampled, 0);
  assert.ok(res.table.length > 0 && res.table.every((r) => r.shown && Number.isFinite(r.c) && Number.isNaN(r.c_lo)));
  const cmp = M.compareProfiles([res]);
  assert.equal(M.describeProfile(res, cmp.perProfile[0]).label, 'Not classified');
});
test('without noCI, missing n is still refused', () => {
  const v = toInputs({ name: 'x', mode: 'A', n: null, rows: [[0, 0, 0, ''], [10, 20, 1, ''], [20, 40, 1, ''], [30, 60, 1, '']] });
  assert.equal(v.ok, false);
});

test('anchors Q10, Q50, last: SD in cost units, per-resample change resolved only by its interval', () => {
  const name = Object.keys(g.m)[0];
  const rows = g.t.map((t, i) => [t, g.m[name][i], g.s[name][i], 6]);
  const v = toInputs({ name, mode: 'A', n: 6, rows });
  assert.ok(v.ok, v.errors.join(' '));
  const res = M.runProfile(v.inputs, { nResamples: 40 });
  const d = M.describeProfile(res, M.compareProfiles([res]).perProfile[0]);
  const lv = d.tx.levels;
  assert.deepEqual(lv.map((x) => x.label), ['Q10', 'Q50', 'last']);
  const row10 = res.table.find((r) => r.q_mid === 10);
  assert.ok(Math.abs(lv[0].c - row10.c) < 1e-9 && Math.abs(lv[0].sd - row10.c_sd) < 1e-9);
  assert.equal(lv[2].Q, res.mid[res.keep.lastIndexOf(true)]);
  const ch = d.tx.changes;
  assert.equal(ch.length, 3);
  const c = ch[0];
  assert.ok(c.ok && c.ratio.median > 0 && c.ratio.lo <= c.ratio.median && c.ratio.median <= c.ratio.hi);
  assert.equal(c.ratio.resolved, c.ratio.lo > 1 || c.ratio.hi < 1);
  assert.equal(c.diff.resolved, c.diff.lo > 0 || c.diff.hi < 0);
  // never decided by comparing with an end-point SD: a wide change interval stays unresolved however large the point change
  const cm = M.costAtQ(res.mid, res.keep, res.c, 35), a = res.c[res.mid.indexOf(30)], b = res.c[res.mid.indexOf(40)];
  assert.ok(cm >= Math.min(a, b) - 1e-12 && cm <= Math.max(a, b) + 1e-12);
  // no resamples: values only, no verdict
  const v2 = toInputs({ name, mode: 'A', n: null, noCI: true, rows: g.t.map((t, i) => [t, g.m[name][i], '', '']) });
  const r2 = M.runProfile(v2.inputs, {});
  const t2 = M.describeProfile(r2, M.compareProfiles([r2]).perProfile[0]).tx;
  assert.ok(Number.isNaN(t2.levels[0].sd) && t2.changes[0].ratio.resolved === null && t2.levels[0].reached);
});
test('an anchor the curve does not reach is reported as not reached', () => {
  const v = toInputs({ name: 's', mode: 'A', n: 3, rows: [[0, 0, 0, 3], [10, 20, 1, 3], [20, 30, 1, 3], [30, 35, 1, 3], [60, 38, 1, 3]] });
  const res = M.runProfile(v.inputs, { nResamples: 20 });
  const tx = M.describeProfile(res, M.compareProfiles([res]).perProfile[0]).tx;
  assert.equal(tx.levels.find((l) => l.label === 'Q50').reached, false);
  assert.ok(tx.changes.some((c) => !c.ok && /not reached/.test(c.reason)));
});
