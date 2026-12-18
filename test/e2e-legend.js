// Legend: stacks under the title by default, can be dragged, and snaps to top / right / left / bottom.
const fs = require('node:fs');
module.exports = async (win, app) => {
  const OUT = process.env.E2E_OUT || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let failed = false; const check = (n, ok) => { console.log('[e2e]', ok ? 'PASS' : 'FAIL', n); if (!ok) failed = true; };
  const shot = async (n) => { await sleep(400); fs.writeFileSync(`${OUT}/${n}.png`, (await win.webContents.capturePage()).toPNG()); };
  try {
    win.setSize(1440, 900); await sleep(900);
    const g = require('./golden.json'); const names = ['Mod', 'Micro1:1', 'HotM1:1'];
    const rows = [['Time', ...names.flatMap((n) => [n, 'SD'])].join('\t')];
    g.t.forEach((t, r) => rows.push([t, ...names.flatMap((n) => [g.m[n][r], g.s[n][r]])].join('\t')));
    await js(`(() => { const i = document.querySelector('input[data-r="0"][data-c="0"]'); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(rows.join('\n'))}); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(500);
    await js(`window.__app.state.model.groups.forEach((g) => { g.nrep = '2'; }); window.__app.sheet.rebuild(); window.__app.setView('cost')`);
    await js(`document.querySelector('#calc').click()`);
    for (let i = 0; i < 600 && !(await js(`!!window.__app.state.run`)); i++) await sleep(500);
    await sleep(500);
    const side = () => js(`document.querySelector('#viewBody .plotlegend').dataset.side`);
    check('default legend sits at the top', (await side()) === 'top');
    check('legend has three entries', await js(`document.querySelectorAll('#viewBody .plotbox .plotlegend')[0].querySelectorAll('text').length === 3`));
    check('no free-floating curve labels remain', await js(`document.querySelectorAll('.plotlabel').length === 0`));
    await shot('L1_top');
    const drag = (dxFrac, dyFrac) => js(`(() => { const svg = document.querySelector('#viewBody .plotbox svg'), g = svg.querySelector('.plotlegend'); const P = (n, x, y) => g.dispatchEvent(new PointerEvent(n, { bubbles: true, clientX: x, clientY: y, pointerId: 1 }));
      const r = svg.getBoundingClientRect(), b = g.getBoundingClientRect(); const sx = b.x + 10, sy = b.y + 5; P('pointerdown', sx, sy); P('pointermove', sx + ${dxFrac} * r.width, sy + ${dyFrac} * r.height); P('pointerup', sx + ${dxFrac} * r.width, sy + ${dyFrac} * r.height); })()`);
    await drag(0.9, 0.35); await sleep(400); check('dragged right snaps to right', (await side()) === 'right'); await shot('L2_right');
    await drag(-0.9, 0.0); await sleep(400); check('dragged left snaps to left', (await side()) === 'left'); await shot('L3_left');
    await drag(0.4, 0.9); await sleep(400); check('dragged down snaps to bottom', (await side()) === 'bottom'); await shot('L4_bottom');
    await drag(0.0, -0.9); await sleep(400); check('dragged up snaps back to top', (await side()) === 'top');
  } catch (e) { failed = true; console.error('[e2e] ERROR', e); }
  app.exit(failed ? 1 : 0);
};
