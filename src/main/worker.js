'use strict';
// Worker thread: runs kinetic fits off the UI thread.
const { parentPort } = require('node:worker_threads');
const K = require('../core/kinetics');

parentPort.on('message', (msg) => {
  try {
    if (msg.type === 'fit') {
      const out = K.fitAll(msg.models, msg.data, msg.opt);
      const strip = (f) => f; // fits are plain objects
      parentPort.postMessage({ id: msg.id, ok: true, result: { fits: out.fits.map(strip), ranked: out.ranked.map((f) => f.id), notes: out.notes } });
    }
  } catch (e) {
    parentPort.postMessage({ id: msg.id, ok: false, error: String(e && e.stack || e) });
  }
});
