'use strict';
// Data model and import validation, spec section 2.
const { mean, sdSample } = require('./util');

function newProfile(name, mode = 'A') {
  return {
    id: 'p' + Math.random().toString(36).slice(2, 9),
    name, mode,                       // 'A' summary (Time, Mean, SD, n) | 'B' replicates (Time, Rep1..RepR)
    n: null,                          // REQUIRED for mode A: replicates behind each mean (per-row n column overrides)
    include: true,
    rows: mode === 'A'
      ? Array.from({ length: 10 }, () => ['', '', '', ''])
      : Array.from({ length: 10 }, () => ['', '', '', '']),
    nReps: mode === 'B' ? 3 : 0,
  };
}

/** Parse clipboard / csv text into a grid of strings. Tab- or comma/semicolon-separated. */
function parseTable(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
  if (!lines.length) return [];
  const sep = lines[0].includes('\t') ? '\t' : (lines[0].includes(';') && !lines[0].includes(',') ? ';' : (lines[0].includes(',') ? ',' : '\t'));
  return lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, '')));
}

const num = (x) => {
  if (x === '' || x === null || x === undefined) return NaN;
  const v = typeof x === 'number' ? x : Number(String(x).replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
};
const blank = (x) => x === '' || x === null || x === undefined;

/**
 * Convert a profile (as edited in the grid) to MTC inputs, with validation (spec section 2).
 * @returns {{ok:boolean, errors:string[], warnings:string[], inputs?:{name,t,m,s,n,reps?}}}
 */
function toInputs(profile) {
  const errors = [], warnings = [];
  const name = profile.name || 'profile';
  let pts = [];     // {t, m, s, n, rep?: number[]}

  if (profile.mode === 'A') {
    for (const r of profile.rows) {
      if (r.every(blank)) continue;
      const t = num(r[0]), m = num(r[1]);
      let s = num(r[2]);
      if (Number.isNaN(s)) s = 0;                   // SD is optional: it only draws error bars
      const nn = blank(r[3]) ? NaN : num(r[3]);
      if (Number.isNaN(t) || Number.isNaN(m)) { errors.push(`Row with Time="${r[0]}" Mean="${r[1]}": values must be numbers.`); continue; }
      if (t < 0 || m < 0 || s < 0) errors.push(`Time ${t}: negative values are not allowed.`);
      pts.push({ t, m, s, n: Number.isNaN(nn) ? profile.n : nn });
    }
  } else {
    const nR = profile.nReps;
    const vessels = Array.from({ length: nR }, () => []);
    for (const r of profile.rows) {
      if (r.every(blank)) continue;
      const t = num(r[0]);
      if (Number.isNaN(t)) { errors.push(`Row with Time="${r[0]}": must be a number.`); continue; }
      const vals = [];
      for (let v = 0; v < nR; v++) {
        const x = num(r[1 + v]);
        if (!blank(r[1 + v]) && Number.isNaN(x)) errors.push(`Time ${t}, replicate ${v + 1}: not a number.`);
        vals.push(x);
        vessels[v].push(x);
      }
      const ok = vals.filter((x) => !Number.isNaN(x));
      if (ok.some((x) => x < 0)) errors.push(`Time ${t}: negative values are not allowed.`);
      if (!ok.length) { errors.push(`Time ${t}: no replicate values.`); continue; }
      pts.push({ t, m: mean(ok), s: sdSample(ok), n: ok.length, rep: vals });
    }
  }
  if (errors.length) return { ok: false, errors, warnings };
  if (pts.length < 3) return { ok: false, errors: [`${name}: at least 3 time points are required.`], warnings };

  pts.sort((a, b) => a.t - b.t);
  for (let i = 1; i < pts.length; i++) if (pts[i].t === pts[i - 1].t) errors.push(`Duplicate time ${pts[i].t} min.`);
  if (errors.length) return { ok: false, errors, warnings };

  if (pts[0].t !== 0) {
    pts.unshift({ t: 0, m: 0, s: 0, n: pts[0].n, rep: pts[0].rep ? pts[0].rep.map(() => 0) : undefined });
    warnings.push('Row (0, 0, 0) was added: the profile must start at t = 0.');
  } else if (pts[0].m !== 0) {
    warnings.push(`The t = 0 row had a mean of ${pts[0].m}; it was set to 0.`);
    pts[0].m = 0;
  }
  const nonMono = [];
  for (let i = 1; i < pts.length; i++) if (pts[i].m < pts[i - 1].m - 1e-12) nonMono.push(`${pts[i].t} min`);
  if (nonMono.length) warnings.push(`Means decrease at ${nonMono.join(', ')}: made non-decreasing by the isotonic step, not removed.`);

  const inputs = { name, t: pts.map((p) => p.t), m: pts.map((p) => p.m), s: pts.map((p) => p.s), n: pts.map((p) => p.n) };
  return { ok: true, errors: [], warnings, inputs };
}

module.exports = { newProfile, parseTable, toInputs, num, blank };
