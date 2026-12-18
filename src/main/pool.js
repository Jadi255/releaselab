'use strict';
const { Worker } = require('node:worker_threads');
const os = require('node:os');
const path = require('node:path');

class Pool {
  constructor(size) {
    this.size = size || Math.max(1, Math.min(os.availableParallelism ? os.availableParallelism() : os.cpus().length, 12) - 1);
    this.workers = [];
    this.queue = [];
    this.seq = 0;
    for (let i = 0; i < this.size; i++) this._spawn();
  }

  _spawn() {
    const w = new Worker(path.join(__dirname, 'worker.js'));
    const slot = { w, busy: null };
    w.on('message', (m) => {
      const job = slot.busy;
      if (!job || m.id !== job.id) return;
      if (m.tick) { if (job.onTick) job.onTick(m.done); return; }
      slot.busy = null;
      if (m.ok) job.resolve(m); else job.reject(new Error(m.error));
      this._pump();
    });
    w.on('error', (e) => { const job = slot.busy; slot.busy = null; if (job) job.reject(e); this._respawn(slot); });
    this.workers.push(slot);
  }

  _respawn(slot) {
    const i = this.workers.indexOf(slot);
    if (i >= 0) this.workers.splice(i, 1);
    this._spawn(); this._pump();
  }

  run(task, onTick) {
    return new Promise((resolve, reject) => {
      this.queue.push({ task, resolve, reject, onTick, id: ++this.seq });
      this._pump();
    });
  }

  _pump() {
    for (const slot of this.workers) {
      if (slot.busy || !this.queue.length) continue;
      const job = this.queue.shift();
      slot.busy = job;
      slot.w.postMessage({ ...job.task, id: job.id });
    }
  }

  close() { for (const s of this.workers) s.w.terminate(); this.workers = []; }
}

module.exports = { Pool };
