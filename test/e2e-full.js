// Expanded results view: sheet hidden, nothing needs horizontal scrolling; curves-to-fit is a table.
const fs = require('node:fs');
module.exports = async (win, app) => {
  const OUT = process.env.E2E_OUT || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (expr, ms = 240000) => { const t0 = Date.now(); for (;;) { if (await js(expr)) return; if (Date.now() - t0 > ms) throw new Error('timeout: ' + expr); await sleep(300); } };
  let failed = false; const check = (n, ok) => { console.log('[e2e]', ok ? 'PASS' : 'FAIL', n); if (!ok) failed = true; };
  const shot = async (n) => { await sleep(500); fs.writeFileSync(`${OUT}/${n}.png`, (await win.webContents.capturePage()).toPNG()); };
  const overflow = () => js(`(() => { const b = document.querySelector('#viewBody'), R = b.getBoundingClientRect().right + 1; const bad = [...b.querySelectorAll('table, svg, .card')].filter((e) => e.getBoundingClientRect().right > R).map((e) => e.tagName + ':' + (e.className.baseVal || e.className)); return { sw: b.scrollWidth - b.clientWidth, bad: bad.slice(0, 5) }; })()`);
  try {
    win.setSize(1440, 900); await sleep(900);
    const g = require('./golden.json'); const names = ['Mod', 'Micro1:1', 'Micro1:2', 'HotM1:1', 'HotM1:2'];
    const rows = [['Time', ...names.flatMap((n) => [n, 'SD'])].join('\t')];
    g.t.forEach((t, r) => rows.push([t, ...names.flatMap((n) => [g.m[n][r], g.s[n][r]])].join('\t')));
    await js(`(() => { const i = document.querySelector('input[data-r="0"][data-c="0"]'); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(rows.join('\n'))}); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(500);
    await js(`window.__app.state.model.groups.forEach((g) => { g.nrep = '3'; }); window.__app.sheet.rebuild(); window.__app.setView('cost')`);
    await js(`document.querySelector('#calc').click()`); await until(`!!window.__app.state.run`); await sleep(500);
    await js(`window.__app.setView('models')`); await sleep(300);
    check('curves to fit is a table like the MTC tab', await js(`!!document.querySelector('#viewBody table [data-fset]') && !document.querySelector('.chip')`));
    await js(`document.querySelector('[data-fset]').click()`); await sleep(300);
    check('unticking a curve works from the table', await js(`window.__app.state.fitSet.length === 4`));
    await js(`document.querySelector('#fitAll').click()`); await sleep(300);
    check('select-all ticks every curve', await js(`window.__app.state.fitSet.length === 5`));
    await js(`document.querySelector('#fit').click()`); await until(`Object.keys(window.__app.state.fits).length === 5`); await sleep(800);
    for (const [w, h] of [[1440, 900], [1920, 1080]]) {
      win.setSize(w, h); await sleep(700);
      await js(`window.__app.toggleFull(true)`); await sleep(600);
      check(`${w}: sheet hidden in the expanded view`, await js(`getComputedStyle(document.querySelector('#sheetPane')).display === 'none' && document.querySelector('#viewPane').getBoundingClientRect().width > window.innerWidth - 40`));
      for (const v of ['models', 'cost', 'release']) {
        await js(`window.__app.setView('${v}')`); await sleep(900);
        const o = await overflow(); check(`${w}: ${v} fits horizontally without scrolling (${JSON.stringify(o)})`, o.sw <= 0 && o.bad.length === 0);
        if (v === 'models') { await shot(`X${w}_fits`); await js(`document.querySelector('#viewBody').scrollTop = document.querySelector('#viewBody .card > .tablewrap').closest('.card').offsetTop - 40`); const o2 = await overflow(); check(`${w}: model tables fit (${JSON.stringify(o2)})`, o2.sw <= 0 && o2.bad.length === 0); await shot(`X${w}_tables`); }
        if (v === 'cost') await shot(`X${w}_cost`);
      }
      await js(`window.__app.toggleFull(false)`); await sleep(500);
      check(`${w}: leaving the expanded view restores the sheet`, await js(`getComputedStyle(document.querySelector('#sheetPane')).display !== 'none'`));
    }
    await js(`window.__app.toggleFull(true)`); await sleep(300); await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(300);
    check('Esc leaves the expanded view', await js(`!document.querySelector('#layout').classList.contains('full')`));
  } catch (e) { failed = true; console.error('[e2e] ERROR', e); }
  app.exit(failed ? 1 : 0);
};
