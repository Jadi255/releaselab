// A saved .rlab keeps the MTC and kinetics results; results that were out of date when saved come back flagged, not lost.
module.exports = async (win, app) => {
  const js = (c) => win.webContents.executeJavaScript(c, true), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let failed = false; const check = (n, ok) => { console.log('[e2e]', ok ? 'PASS' : 'FAIL', n); if (!ok) failed = true; };
  const waitFor = async (expr) => { for (let i = 0; i < 300 && !(await js(expr)); i++) await sleep(500); };
  try {
    win.setSize(1500, 950); await sleep(900);
    const g = require('./golden.json'); const rows = [['Time', 'Mod', 'SD'].join('\t')];
    g.t.forEach((t, r) => rows.push([t, g.m.Mod[r], g.s.Mod[r]].join('\t')));
    await js(`(() => { const i = document.querySelector('input[data-r="0"][data-c="0"]'); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(rows.join('\n'))}); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`); await sleep(500);
    await js(`window.__app.setView('cost')`); await js(`document.querySelector('#calc').click()`); await waitFor(`!!window.__app.state.run`);
    await js(`window.__app.setView('models')`); await sleep(300); await js(`window.__app.fitModels()`); await waitFor(`Object.keys(window.__app.state.fits).length > 0`); await sleep(500);
    // entering n does not invalidate the results
    await js(`document.querySelector('[data-nchip="0"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); (() => { const i = document.querySelector('[data-nchip="0"] input'); i.value = '3'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`); await sleep(300);
    check('entering n keeps the results up to date', await js(`window.__app.state.run.ver === window.__app.state.ver && Object.values(window.__app.state.fits).every((f) => f.ver === window.__app.state.ver)`));
    const fresh = async (path) => { await js(`window.__app.state.path = ${JSON.stringify(path)}; window.__app.saveProject()`); await sleep(500); };
    await fresh('/tmp/e2e-save-1.rlab');
    // results changed after calculation: still saved, flagged
    await js(`window.__app.state.ver++`);
    await fresh('/tmp/e2e-save-2.rlab');
    for (const [f, stale] of [['/tmp/e2e-save-1.rlab', false], ['/tmp/e2e-save-2.rlab', true]]) {
      const r = await js(`(async () => { const a = window.__app; a.state.run = null; a.state.fits = {}; const r = await window.api.openPath(${JSON.stringify(f)}); await a.openProject(r); const s = a.state; return JSON.stringify({ run: !!s.run, fits: Object.keys(s.fits).length, nfit: Object.values(s.fits)[0] && Object.values(s.fits)[0].result.fits.length, runStale: s.run && s.run.ver !== s.ver, fitStale: Object.values(s.fits).some((x) => x.ver !== s.ver), n: s.model.groups[0].nrep }); })()`);
      const o = JSON.parse(r);
      check(`${stale ? 'out-of-date' : 'current'} project: MTC and kinetics results are restored`, o.run && o.fits === 1 && o.nfit >= 7 && o.n === '3');
      check(`${stale ? 'out-of-date results are flagged for recalculation' : 'current results are not flagged'}`, o.runStale === stale && o.fitStale === stale);
    }
  } catch (e) { failed = true; console.error('[e2e] ERROR', e); }
  app.exit(failed ? 1 : 0);
};
