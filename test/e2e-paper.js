// Manuscript method end to end: infill dataset (means only, no SD, no n) must give the manuscript's cost behaviour.
module.exports = async (win, app) => {
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let failed = false; const check = (n, ok) => { console.log('[e2e]', ok ? 'PASS' : 'FAIL', n); if (!ok) failed = true; };
  try {
    win.setSize(1500, 950); await sleep(900);
    const fx = require('./paper-fixture.json'); const names = Object.keys(fx), t = fx.Acid_50.t;
    const rows = [['Time', ...names].join('\t')];
    t.forEach((tt, r) => rows.push([tt, ...names.map((n) => (fx[n].m[r] === undefined ? '' : fx[n].m[r]))].join('\t')));
    await js(`(() => { const i = document.querySelector('input[data-r="0"][data-c="0"]'); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(rows.join('\n'))}); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(600);
    check('no method selector in settings', await js(`(() => { window.__app.toggleDrawer && 0; return !document.querySelector('[data-method]'); })()`));
    check('defaults follow the manuscript (dQ 2%, Q_start 1%, six spans, no robustness iterations), and there is no observed-data option', await js(`window.__app.state.settings.dQ === 2 && window.__app.state.settings.qStart === 1 && window.__app.state.settings.spanStep === 0.1 && window.__app.state.settings.robustIter === 0 && !document.querySelector('[data-source]') && !/Observed data only/.test(document.body.innerHTML)`));
    await js(`window.__app.state.settings.dQ = 2; window.__app.state.settings.qStart = 1; window.__app.setView('cost')`);
    await js(`document.querySelector('#calc').click()`);
    for (let i = 0; i < 120 && !(await js(`!!window.__app.state.run`)); i++) await sleep(250);
    const r = JSON.parse(await js(`JSON.stringify(window.__app.state.run.results.map((x) => ({ n: x.name, nSpans: x.nSpans, t: x.table.filter((q) => q.shown).map((q) => [q.q_mid, q.c, q.c_lo, q.c_hi]) })))`));
    const at = (k, Q) => (r[k].t.find((q) => q[0] === Q) || [])[1];
    check('three profiles, paper mode, 6 spans', r.length === 3 && r.every((x) => x.nSpans === 6));
    check('100% infill cost 6 -> 16 rises about 4x (manuscript 4.11)', at(2, 16) / at(2, 6) > 3.7 && at(2, 16) / at(2, 6) < 4.5);
    check('75% infill rises about 1.4x (manuscript 1.42)', at(1, 16) / at(1, 6) > 1.3 && at(1, 16) / at(1, 6) < 1.55);
    check('50% infill roughly flat (manuscript 1.08)', at(0, 16) / at(0, 6) > 0.95 && at(0, 16) / at(0, 6) < 1.2);
    check('cost at 14% about 6, 13, 40 min/% (manuscript)', Math.abs(at(0, 14) - 6) < 1.5 && Math.abs(at(1, 14) - 13) < 2 && Math.abs(at(2, 14) - 40) < 8);
    const txt = await js(`document.querySelector('#viewBody').textContent`);
    check('Cost tab has the per-time table and states the band is a range across spans', /range across/i.test(txt) && /Cost at each sampling time/.test(txt));
    check('no "resolved" verdict tags and no n/SD prompt', !(await js(`[...document.querySelectorAll('#viewBody .tag')].some((e) => /resolved/i.test(e.innerText))`)) && !/enter n/i.test(txt));
    const errs = []; win.webContents.on('console-message', (e, lvl, msg) => { if (lvl >= 3) errs.push(msg); });
    await js(`document.querySelector('[data-view="models"]').click()`); await sleep(500);
    await js(`document.querySelector('[data-view="cost"]').click()`); await sleep(500);
    check('no console errors', errs.length === 0);
    const img = await win.webContents.capturePage(); require('fs').writeFileSync('/tmp/paper-cost.png', img.toPNG());
  } catch (e) { failed = true; console.error('[e2e] ERROR', e); }
  app.exit(failed ? 1 : 0);
};
