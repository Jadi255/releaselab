// Pasting a table copied from Excel (with a header row) builds the formulations, SD columns and n automatically.
module.exports = async (win, app) => {
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let failed = false; const check = (n, ok) => { console.log('[e2e]', ok ? 'PASS' : 'FAIL', n); if (!ok) failed = true; };
  try {
    win.setSize(1440, 860); await sleep(900);
    const tsv = ['Time\tMod\tSD\tn\tHotM\tSD', '0\t0\t0\t6\t0\t0', '10\t12.2\t1.5\t\t19\t1.1', '20\t23.9\t3.7\t\t35\t2.0', '40\t41\t4\t\t55\t2.2'].join('\n');
    await js(`(() => { const i = document.querySelector('input[data-r="0"][data-c="0"]'); i.focus();
      const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(tsv)});
      i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(500);
    const st = await js(`(() => { const m = window.__app.state.model; return JSON.stringify({ g: m.groups.map((g) => [g.name, g.expanded, g.nrep, g.release.slice(0,4), g.sd.slice(0,4)]), t: m.times.slice(0,4) }); })()`);
    const o = JSON.parse(st);
    check('two formulations created from the header', o.g.length === 2 && o.g[0][0] === 'Mod' && o.g[1][0] === 'HotM');
    check('SD columns opened automatically', o.g[0][1] && o.g[1][1]);
    check('n taken from the n column into the header chip', o.g[0][2] === '6');
    check('values placed correctly', o.g[1][3][2] === '35' && o.g[0][4][1] === '1.5' && o.t[3] === '40');
    check('legend lists the two formulations', await js(`document.querySelectorAll('.plotlegend').length === 1 && document.querySelectorAll('.plotlegend text').length === 2`));
    // undo returns to the empty sheet
    await js(`document.querySelector('input[data-r="0"][data-c="0"]').dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}))`);
    await sleep(300);
    check('Ctrl+Z undoes the paste', await js(`window.__app.state.model.groups.length === 1 && window.__app.state.model.times.every((t) => t === '')`));
  } catch (e) { failed = true; console.error('[e2e] ERROR', e); }
  app.exit(failed ? 1 : 0);
};
