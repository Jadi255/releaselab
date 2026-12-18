// Headless end-to-end smoke test: drives the real UI through the DOM and saves screenshots.
const fs = require('node:fs');
const OUT = process.env.E2E_OUT || '/tmp/shots';
module.exports = async (win, app) => {
  fs.mkdirSync(OUT, { recursive: true });
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => { await sleep(400); fs.writeFileSync(`${OUT}/${name}.png`, (await win.webContents.capturePage()).toPNG()); };
  const until = async (expr, ms = 240000) => { const t0 = Date.now(); for (;;) { if (await js(expr)) return; if (Date.now() - t0 > ms) throw new Error('timeout: ' + expr); await sleep(300); } };
  const log = (...a) => console.log('[e2e]', ...a);
  let failed = false;
  const check = (name, ok) => { log(ok ? 'PASS' : 'FAIL', name); if (!ok) failed = true; };
  try {
    win.setSize(1440, 900); await sleep(900);
    check('empty state shows hint', await js(`/Type or paste/.test(document.querySelector('#viewBody').innerText)`));
    // type into real inputs, like a user
    await js(`(() => {
      const set = (r,c,v) => { const i = document.querySelector('input[data-r="'+r+'"][data-c="'+c+'"]'); i.value = v; i.dispatchEvent(new Event('input', {bubbles:true})); i.dispatchEvent(new Event('change', {bubbles:true})); };
      const T=[0,5,10,20,30,60,90,120,180,240], M=[0,5.4,12.15,23.85,33.35,49.5,62.35,73.35,80.5,86.9];
      T.forEach((x,r)=>{ set(r,0,x); set(r,1,M[r]); });
    })()`);
    await sleep(400);
    check('chart renders without SD', await js(`document.querySelectorAll('#viewBody svg circle').length >= 10`));
    check('SD column starts collapsed', await js(`getComputedStyle(document.querySelector('[data-g="0"][data-k="sd"]')).width === '0px' || document.querySelector('[data-g="0"][data-k="sd"]').classList.contains('hid')`));
    await shot('01_means_only');
    // expand, type SDs
    await js(`document.querySelector('[data-xp="0"]').click()`); await sleep(500);
    await js(`(() => {
      const S=[0,0.565685425,1.48492424,3.74766594,7.424621202,9.050966799,7.14177849,7.424621202,4.808326112,1.13137085];
      S.forEach((v,r)=>{ const i = document.querySelector('input[data-r="'+r+'"][data-c="2"]'); i.value = v; i.dispatchEvent(new Event('input', {bubbles:true})); });
    })()`);
    await sleep(500);
    const bars = await js(`document.querySelectorAll('#viewBody svg line').length`);
    check('error bars drawn after SD entered', bars > 40);
    await shot('02_with_sd');
    // MTC without n: the curve is still computed, with no interval band
    await js(`window.__app.setView('cost')`); await sleep(500);
    check('cost view offers Calculate without asking for n', await js(`!!document.querySelector('#calc') && !/replicates behind each mean/.test(document.querySelector('#viewBody').innerText)`));
    await js(`document.querySelector('#calc').click()`);
    await until(`!!window.__app.state.run`); await sleep(500);
    check('curve drawn without n', await js(`document.querySelectorAll('#viewBody .plotbox path').length > 0 && !!window.__app.state.run.results[0].table.length`));
    check('range across spans is stated', await js(`window.__app.state.run.results[0].nSpans === 6 && /range across/i.test(document.querySelector('#viewBody').textContent)`));
    await shot('03_no_n_curve');
    await js(`window.__app.state.run = null; window.__app.setView('release')`); await sleep(200);
    // set n via the header chip (double-click, type, Enter)
    await js(`document.querySelector('[data-nchip="0"]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
    await js(`(() => { const i = document.querySelector('[data-nchip="0"] input'); i.value = '2'; i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); })()`);
    await sleep(300);
    check('chip reads n=2', await js(`document.querySelector('[data-nchip="0"]').textContent.trim() === 'n=2'`));
    await js(`(() => { })()`);
    await js(`window.__app.setView('cost')`); await sleep(300);
    await js(`document.querySelector('#calc').click()`);
    await until(`!!window.__app.state.run`);
    await sleep(600);
    check('cost view shows summary and no label', await js(`/Results/.test(document.querySelector('#viewBody').innerText) && /C′/.test(document.querySelector('#viewBody').innerText) && !/(Flat-like|Bounded|Divergent|Undetermined|TCR)/.test(document.querySelector('#viewBody').textContent)`));
    await shot('04_cost');
    // editing data marks the result stale
    await js(`(() => { const i = document.querySelector('input[data-r="3"][data-c="1"]'); i.value = '24'; i.dispatchEvent(new Event('input', {bubbles:true})); })()`);
    await sleep(500);
    check('stale banner after edit', await js(`/changed after this result/.test(document.querySelector('#viewBody').innerText)`));
    // models
    await js(`window.__app.setView('models')`); await sleep(300);
    await js(`document.querySelector('#fit').click()`);
    await until(`Object.keys(window.__app.state.fits).length > 0`); await sleep(600);
    check('model ranking present', await js(`/ranking by AICc/i.test(document.querySelector('#viewBody').innerText)`));
    await shot('05_models');
    // undo restores previous value
    await js(`document.querySelector('input[data-r="3"][data-c="1"]').dispatchEvent(new Event('change',{bubbles:true}))`);
    log('DONE', failed ? 'WITH FAILURES' : 'ok');
  } catch (e) { failed = true; console.error('[e2e] ERROR', e); try { await shot('99_fail'); } catch (_) {} }
  app.exit(failed ? 1 : 0);
};
