// A result saved by an older version (no anchors, no SD column) must still display on the Cost tab.
module.exports = async (win, app) => {
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let failed = false; const check = (n, ok) => { console.log('[e2e]', ok ? 'PASS' : 'FAIL', n); if (!ok) failed = true; };
  try {
    win.setSize(1500, 950); await sleep(900);
    const g = require('./golden.json'); const rows = [['Time', 'Mod', 'SD'].join('\t')];
    g.t.forEach((t, r) => rows.push([t, g.m.Mod[r], g.s.Mod[r]].join('\t')));
    await js(`(() => { const i = document.querySelector('input[data-r="0"][data-c="0"]'); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(rows.join('\n'))}); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(500);
    await js(`window.__app.state.model.groups[0].nrep = '3'; window.__app.setView('cost')`);
    await js(`document.querySelector('#calc').click()`);
    for (let i = 0; i < 300 && !(await js(`!!window.__app.state.run`)); i++) await sleep(500);
    await js(`(() => { const r = window.__app.state.run; r.desc.forEach((d) => { delete d.tx; }); r.results.forEach((x) => x.table.forEach((t) => { delete t.c_sd; })); window.__app.setView('release'); })()`); await sleep(300);
    const errs = []; win.webContents.on('console-message', (e, lvl, msg) => { if (lvl >= 3) errs.push(msg); });
    await js(`document.querySelector('[data-view="cost"]').click()`); await sleep(600);
    check('Cost tab shows after clicking it with an older result', await js(`document.querySelector('[data-view="cost"]').classList.contains('active') && /Curves to transform/.test(document.querySelector('#viewBody').innerText)`));
    check('no errors in the console', errs.length === 0);
  } catch (e) { failed = true; console.error('[e2e] ERROR', e); }
  app.exit(failed ? 1 : 0);
};
