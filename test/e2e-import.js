// Importing an Excel sheet whose headers read "<name> mean (%)" / "<name> SD (%)", and entering n without any SD column.
module.exports = async (win, app) => {
  const js = (c) => win.webContents.executeJavaScript(c, true), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let failed = false; const check = (n, ok) => { console.log('[e2e]', ok ? 'PASS' : 'FAIL', n); if (!ok) failed = true; };
  try {
    win.setSize(1440, 860); await sleep(900);
    const rows = [['Time (min)', '50% infill mean (%)', '50% infill SD (%)', '75% infill mean (%)', '75% infill SD (%)'], [0, 0, 0, 0, 0], [30, 5.98, 1.5, 1.58, 1.3], [60, 12.08, 1.8, 5.84, 1.6]];
    await js(`window.__app.sheet.loadRows(${JSON.stringify(rows)})`); await sleep(300);
    const g = JSON.parse(await js(`JSON.stringify(window.__app.state.model.groups.map((g) => [g.name, g.expanded, g.release.slice(0, 3), g.sd.slice(0, 3)]))`));
    check('two formulations (SD columns are not formulations)', g.length === 2 && g[0][0] === '50% infill' && g[1][0] === '75% infill');
    check('SD values land in the SD columns, which open automatically', g[0][1] && g[0][3][1] === '1.5' && g[1][3][2] === '1.6' && g[1][2][2] === '5.84');
    await js(`window.__app.sheet.loadRows(${JSON.stringify([['Time', 'A', 'B'], [0, 0, 0], [10, 5, 6]])})`); await sleep(300);
    check('n chip is visible without SD columns', await js(`[...document.querySelectorAll('[data-nchip]')].length === 2 && [...document.querySelectorAll('[data-nchip]')].every((c) => c.offsetParent !== null && c.getBoundingClientRect().width > 10)`));
    await js(`document.querySelector('[data-nchip="0"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await js(`(() => { const i = document.querySelector('[data-nchip="0"] input'); i.value = '3'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`); await sleep(200);
    check('n can be entered', await js(`window.__app.state.model.groups[0].nrep === '3'`));
    require('fs').writeFileSync('/tmp/import-chip.png', (await win.webContents.capturePage()).toPNG());
  } catch (e) { failed = true; console.error('[e2e] ERROR', e); }
  app.exit(failed ? 1 : 0);
};
