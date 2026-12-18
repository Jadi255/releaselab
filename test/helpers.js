const g = require('./golden.json');
const M = require('../src/core/mtc');
const scs = require('./scs_reference.json');
const profile = (k, extra) => ({ name: k, t: g.t, m: g.m[k], s: g.s[k], n: 2, ...extra });
const close = (a, b, rel, abs = 0) => Math.abs(a - b) <= Math.max(abs, rel * Math.abs(b));
module.exports = { g, M, scs, profile, close };
