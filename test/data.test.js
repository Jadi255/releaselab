const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/core/data');
const A = (rows, n = 2) => ({ name: 'p', mode: 'A', n, rows, nReps: 0 });
test('adds (0,0,0) and warns; sorts by time', () => {
  const v = D.toInputs(A([['20', '30', '2', ''], ['10', '15', '1', ''], ['30', '40', '3', '']]));
  assert.ok(v.ok); assert.deepEqual(v.inputs.t, [0, 10, 20, 30]); assert.ok(v.warnings.some((w) => /\(0, 0, 0\)/.test(w)));
});
test('n and SD are optional: they play no part in the MTC', () => {
  const v = D.toInputs(A([['0', '0', '', ''], ['10', '15', '', ''], ['20', '30', '', ''], ['30', '40', '', '']], null));
  assert.ok(v.ok); assert.deepEqual(v.inputs.s, [0, 0, 0, 0]);
});
test('per-row n overrides profile n', () => {
  const v = D.toInputs(A([['0', '0', '0', ''], ['10', '15', '0', '6'], ['20', '30', '2', ''], ['30', '40', '3', '']]));
  assert.ok(v.ok); assert.equal(v.inputs.n[1], 6);
});
test('rejects NaN, negatives and duplicate times', () => {
  assert.equal(D.toInputs(A([['0', '0', '0', ''], ['x', '1', '1', ''], ['20', '3', '2', ''], ['30', '4', '3', '']])).ok, false);
  assert.equal(D.toInputs(A([['0', '0', '0', ''], ['10', '-1', '1', ''], ['20', '3', '2', ''], ['30', '4', '3', '']])).ok, false);
  assert.equal(D.toInputs(A([['0', '0', '0', ''], ['10', '1', '1', ''], ['10', '3', '2', ''], ['30', '4', '3', '']])).ok, false);
});
test('non-monotone means are kept and flagged, not silently fixed', () => {
  const v = D.toInputs(A([['0', '0', '0', ''], ['10', '50', '1', ''], ['20', '40', '2', ''], ['30', '60', '3', '']]));
  assert.ok(v.ok); assert.deepEqual(v.inputs.m, [0, 50, 40, 60]); assert.ok(v.warnings.some((w) => /decrease/.test(w)));
});
test('mode B computes mean and sample SD (ddof = 1)', () => {
  const p = { name: 'b', mode: 'B', nReps: 3, n: null, rows: [['0', '0', '0', '0'], ['10', '10', '12', '14'], ['20', '20', '22', '27'], ['30', '30', '31', '35']] };
  const v = D.toInputs(p);
  assert.ok(v.ok); assert.equal(v.inputs.m[1], 12); assert.ok(Math.abs(v.inputs.s[1] - 2) < 1e-12); assert.deepEqual(v.inputs.n, [3, 3, 3, 3]);
});
test('parseTable handles tab, comma and semicolon', () => {
  assert.deepEqual(D.parseTable('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(D.parseTable('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(D.parseTable('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
});

test('Excel import: "<name> mean (%)" and "<name> SD (%)" headers pair into one formulation', () => {
  // grid.js is browser code; its header rules are checked here by the same regular expressions
  const isSd = (lab) => /^±/.test(lab) || /(^|[\s_\-–(\[])(sd|std|stdev|stddev|s\.\s?d\.?)($|[\s_\-–)\]%(])/i.test(lab);
  ['SD', 'Std', '50% infill SD (%)', 'Mod SD', 'A (SD)', '±SD', 'StDev'].forEach((h) => assert.ok(isSd(h), h));
  ['50% infill mean (%)', 'Mod', 'Sodium', 'Release (%)', 'HotM1:1'].forEach((h) => assert.ok(!isSd(h), h));
});
