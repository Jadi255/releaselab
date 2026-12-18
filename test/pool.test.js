const test = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('../src/main/pool');
const { runMtc } = require('../src/main/run');
const { g, M, profile } = require('./helpers');
test('worker pool result equals single-threaded result (same seed)', async () => {
  const pool = new Pool(2);
  try {
    const p = profile('Mod'); let last = 0;
    const out = await runMtc(pool, [p], { nResamples: 12 }, (f) => { last = f; });
    const ref = M.runProfile(p, { nResamples: 12 });
    assert.equal(out.results[0].nResampled, 12); assert.ok(last > 0.9);
    ref.c.forEach((c, i) => assert.equal(out.results[0].c[i], c));
    ref.C.forEach((row, i) => row.forEach((v, j) => assert.equal(out.results[0].C[i][j], v)));
  } finally { pool.close(); }
});
