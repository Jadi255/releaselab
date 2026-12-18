'use strict';

/** mulberry32 seeded PRNG. */
function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Independent stream for resample i, so results do not depend on how work is split across threads. */
function streamRng(seed, i) {
  let h = (Math.imul((seed >>> 0) ^ 0x9E3779B9, 0x85EBCA6B) + Math.imul(i + 1, 0xC2B2AE35)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x7FEB352D); h ^= h >>> 15; h = Math.imul(h, 0x846CA68B); h ^= h >>> 16;
  const r = mulberry32(h >>> 0);
  r(); r();
  return r;
}

function gaussian(rng) {
  const u = 1 - rng(), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** NaN-aware percentile with linear interpolation (numpy default). p in [0,100]. */
function percentile(arr, p) {
  const a = [];
  for (const x of arr) if (Number.isFinite(x)) a.push(x);
  if (!a.length) return NaN;
  a.sort((x, y) => x - y);
  const pos = (p / 100) * (a.length - 1);
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

function median(arr) {
  const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return NaN;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

function mean(a) { let s = 0; for (const x of a) s += x; return s / a.length; }
function sdSample(a) {
  if (a.length < 2) return 0;
  const m = mean(a); let s = 0;
  for (const x of a) s += (x - m) * (x - m);
  return Math.sqrt(s / (a.length - 1));
}

/** Excel cannot store NaN or Infinity in a numeric cell (it reports a corrupt file), so they become empty cells. */
const cleanRows = (rows) => rows.map((row) => row.map((v) => (typeof v === 'number' && !Number.isFinite(v) ? '' : v === undefined ? '' : v)));

module.exports = { cleanRows, mulberry32, streamRng, gaussian, percentile, median, mean, sdSample };
