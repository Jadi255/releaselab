'use strict';
// Orchestration of an MTC run (also used by tests).
const M = require('../core/mtc');
const K = require('../core/kinetics');

/** Manuscript procedure for every profile; cheap enough to run on the main thread. */
function runMtc(inputs, settings) {
  const S = M.withDefaults(settings);
  const results = inputs.map((p) => M.analyseProfile(p, S));
  const cmp = results.length ? M.compareProfiles(results) : { commonMid: [], perProfile: [] };
  const desc = results.map((r, i) => M.describeProfile(r, cmp.perProfile[i]));
  return { settings: S, results, cmp, desc };
}

/** Kinetic fits for one profile; also attaches the model-implied cost curves. */
function fitProfile(input, models, opt, S) {
  const w = M.bandWidths(input.s);
  const data = { t: input.t, y: input.m, w };
  const out = K.fitAll(opt.custom && opt.custom.expr && !models.includes('custom') ? [...models, 'custom'] : models, data, opt);
  const Qmax = Math.max(...input.m);
  for (const f of out.fits) {
    if (!f.ok) continue;
    const lo = Math.max(0.5, S.qStart), hi = Qmax * 0.95;
    f.cost = K.modelCostCurve(f, lo, hi);
  }
  return { fits: out.fits, ranked: out.ranked.map((f) => f.id), notes: out.notes };
}

/** JSON-safe copy of a result (typed arrays -> arrays). */
function serializeResult(r) {
  const o = { ...r };
  o.tg = Array.from(r.tg); o.f = Array.from(r.f);
  return o;
}

module.exports = { runMtc, fitProfile, serializeResult };
