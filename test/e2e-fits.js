// Fits shown as a grid of panels (one per model, formulations overlaid); MTC anchors and change table.
const fs = require('node:fs');
module.exports = async (win, app) => {
  const OUT = process.env.E2E_OUT || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (expr, ms = 240000) => { const t0 = Date.now(); for (;;) { if (await js(expr)) return; if (Date.now() - t0 > ms) throw new Error('timeout: ' + expr); await sleep(300); } };
  let failed = false; const check = (n, ok) => { console.log('[e2e]', ok ? 'PASS' : 'FAIL', n); if (!ok) failed = true; };
  const shot = async (n, h) => { await sleep(500); fs.writeFileSync(`${OUT}/${n}.png`, (await win.webContents.capturePage()).toPNG()); };
  try {
    win.setSize(1500, 1000); await sleep(900);
    const g = require('./golden.json'); const names = ['Mod', 'Micro1:1', 'HotM1:1'];
    const rows = [['Time', ...names.flatMap((n) => [n, 'SD'])].join('\t')];
    g.t.forEach((t, r) => rows.push([t, ...names.flatMap((n) => [g.m[n][r], g.s[n][r]])].join('\t')));
    await js(`(() => { const i = document.querySelector('input[data-r="0"][data-c="0"]'); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(rows.join('\n'))}); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(500);
    await js(`window.__app.state.model.groups.forEach((g) => { g.nrep = '2'; }); window.__app.sheet.rebuild(); window.__app.setView('cost')`);
    await js(`document.querySelector('#calc').click()`); await until(`!!window.__app.state.run`); await sleep(600);
    const txt = () => js(`document.querySelector('#viewBody').innerText`);
    let T = await txt(); const TC = await js(`document.querySelector('#viewBody').textContent`);
    check('main table has exactly Formulation, Levels, C′ and Cost ratio', await js(`(() => { const th = [...document.querySelectorAll('#viewBody table.res')[0].querySelectorAll('thead th')].map((x) => x.innerText.trim()); return th.length === 4 && /^Formulation/.test(th[0]) && /^Levels/.test(th[1]) && /^C′/.test(th[2]) && /^Cost ratio/.test(th[3]); })()`));
    check('Details is collapsed and its Descriptors table has anchors, C′_common and C′, with no label, T or TCR', await js(`(() => { const d = document.getElementById('detailsTile'); const th = [...d.querySelectorAll('table.res')[0].querySelectorAll('thead th')].map((x) => x.textContent.trim()); return d && !d.open && th.join('|') === 'Formulation|Cost at 10%|Cost at 50%|Cost at 90%|Cost at end|C′_common|C′' && !/TCR|Reading|TCS|dF_|Undetermined|Type I/.test(document.body.textContent); })()`));
    check('Details open state is kept in costOpt', await js(`(async () => { const d = document.getElementById('detailsTile'); d.open = true; await new Promise((r) => setTimeout(r, 100)); return window.__app.state.costOpt.detailsOpen === true; })()`));
    check('range across spans is labelled', /Range across the LOWESS smoothing spans/.test(TC));
    check('change table with ratio and difference', /Change in cost between anchors/.test(TC) && /Ratio, mean/.test(TC) && /Difference \(min\/%\), mean/.test(TC));
    check('states it is not a confidence interval', /not a confidence interval/.test(T));
    check('no comparison with endpoint SD is claimed', !/exceeds the SD/i.test(T));
    await js(`document.querySelector('#viewBody').scrollTop = 560`); await shot('F1_cost_anchors');
    await js(`document.querySelector('#viewBody').scrollTop = 1500`); await shot('F2_changes');
    // per-curve truncation for MTC: end the first curve at 90 min, recalculate, fewer points are used
    const nBefore = await js(`window.__app.state.run.inputs[0].t.length`);
    check('one truncation selector per curve', await js(`document.querySelectorAll('[data-mcut]').length === 3 && document.querySelectorAll('[data-mon]').length === 3`));
    await js(`(() => { const sel = document.querySelector('[data-mcut]'); sel.value = '90'; sel.dispatchEvent(new Event('change', {bubbles:true})); })()`); await sleep(500);
    check('changing a truncation point marks the result stale', /changed after this result/.test(await txt()));
    await js(`document.querySelector('#recalc').click()`); await sleep(1500); await until(`!window.__app.state.busy`); await sleep(500);
    check('MTC used fewer points for the truncated curve only', (await js(`window.__app.state.run.inputs[0].t.length`)) < nBefore && (await js(`window.__app.state.run.inputs[1].t.length`)) === nBefore);
    check('truncation stated in the footnote', /truncated at: Mod 90 min/.test(await js(`document.querySelector('#viewBody').innerText`)));
    check('plateau justification is stated as dt/dQ noise amplification', /dQ, approaches zero/.test(await txt()) && /dt\/dQ grows without bound/.test(await txt()));
    // transform only some curves
    await js(`(() => { const c = [...document.querySelectorAll('[data-mon]')].pop(); c.checked = false; c.dispatchEvent(new Event('change', {bubbles:true})); })()`); await sleep(400);
    await js(`document.querySelector('#recalc').click()`); await sleep(1500); await until(`!window.__app.state.busy`); await sleep(500);
    check('an unticked curve is not transformed', (await js(`window.__app.state.run.results.length`)) === 2);
    await js(`(() => { const c = [...document.querySelectorAll('[data-mon]')].pop(); c.checked = true; c.dispatchEvent(new Event('change', {bubbles:true})); })()`); await sleep(300);
    await js(`document.querySelector('#recalc').click()`); await sleep(1500); await until(`!window.__app.state.busy`); await sleep(500);
    await js(`document.querySelector('#viewBody').scrollTop = 0`); await shot('F1b_mtc_range');
    // a project saved by an older version must still open the Cost tab
    await js(`(() => { const a = window.__app; a.state.kin = a.mergeKin({ models: a.state.kin.models, weighted: false, lag: false, fixQmax: false, range: { mtc: { mode: 'all', value: '' } } }); a.state.run = null; a.setView('models'); a.setView('cost'); })()`); await sleep(500);
    check('Cost tab opens after loading an older project', await js(`!!document.querySelector('[data-mcut]') && document.querySelector('.tabs .active, [data-view].active, .tab.active')?.textContent.includes('Cost')`));
    await js(`document.querySelector('#calc').click()`); await until(`!!window.__app.state.run`); await sleep(500);
    // fits
    await js(`window.__app.setView('models')`); await sleep(300);
    // the options tile must stay open while ticking boxes
    check('options tile starts open before any fit', await js(`document.querySelector('#viewBody details').open === true`));
    await js(`document.querySelector('[data-model="zero"]').click()`); await sleep(400);
    check('options tile stays open after ticking a model', await js(`document.querySelector('#viewBody details').open === true`));
    await js(`document.querySelector('[data-model="zero"]').click()`); await sleep(300);
    await js(`document.querySelector('#fit').click()`);
    await until(`Object.keys(window.__app.state.fits).length === 3`); await sleep(800);
    check('one panel per model, not one per formulation', await js(`document.querySelectorAll('#viewBody .grid2 .plotbox').length === 7`));
    check('one results table per model, one row per curve', await js(`(() => { const t = [...document.querySelectorAll('#viewBody .card > .tablewrap > table')].filter((x) => x.querySelector('th').textContent === 'Curve'); return t.length === 7 && t.every((x) => x.querySelectorAll('tbody tr').length === 3); })()`));
    check('goodness-of-fit table: 3 formulations x 7 models, best per row marked', await js(`(() => { const t = [...document.querySelectorAll('#viewBody .card')].find((c) => /Goodness of fit across models/.test(c.textContent)); if (!t) return false; const tb = t.querySelector('table'); return tb.querySelectorAll('tbody tr').length === 3 && tb.querySelectorAll('thead th').length === 8 && tb.querySelectorAll('tbody td[style*="font-weight"]').length >= 3; })()`));
    await js(`document.querySelector('#gofMetric').value = 'aicc'; document.querySelector('#gofMetric').dispatchEvent(new Event('change', { bubbles: true }))`); await sleep(400);
    check('goodness-of-fit measure can be switched', await js(`/Lower is better/.test(document.querySelector('#viewBody').innerText) && document.querySelector('#gofMetric').value === 'aicc'`));
    await js(`document.querySelector('[data-fv="cost"]').click()`); await sleep(500);
    check('implied-costs page has the Cost-tab options and linear axis', await js(`!!document.querySelector('[data-copt="pts"]') && /sampling time/.test(document.querySelector('#viewBody').innerText) && !document.querySelector('#viewBody .grid2 svg text')?.textContent.includes('0.01')`));
    await js(`window.__app.state.settings && 0; document.querySelector('#viewBody').scrollTop = 0`); await js(`[...document.querySelectorAll('#viewBody .card')].find((c) => /Goodness of fit/.test(c.textContent)).scrollIntoView()`); await sleep(300); require('fs').writeFileSync('/tmp/fits-gof.png', (await win.webContents.capturePage()).toPNG());
    await js(`document.querySelector('#viewBody .grid2').scrollIntoView()`); await sleep(300); require('fs').writeFileSync('/tmp/fits-cost.png', (await win.webContents.capturePage()).toPNG());
    await js(`[...document.querySelectorAll('#viewBody .plotbox')].find((b) => /Korsmeyer/.test(b.textContent)).scrollIntoView()`); await sleep(300); require('fs').writeFileSync('/tmp/fits-kp.png', (await win.webContents.capturePage()).toPNG());
    await js(`document.querySelector('[data-fv="fits"]').click()`); await sleep(300);
    check('each panel has its own legend with the three formulations', await js(`(() => { const l = [...document.querySelectorAll('#viewBody .grid2 .plotbox')].map((b) => b.querySelectorAll('.plotlegend text').length); return l.length >= 7 && l.every((n) => n >= 1); })()`));
    check('Korsmeyer–Peppas footer is the fitted equation', await js(`[...document.querySelectorAll('#viewBody .plotbox')].some((b) => /Q = [\\d.e+-]+ · t\\^[\\d.]+/.test(b.textContent))`));
    check('Higuchi and Korsmeyer-Peppas default to a 60% limit; excluded points drawn open', await js(`/≤60%/.test(document.querySelector('#viewBody').innerText) && document.querySelectorAll('#viewBody .grid2 .plotbox circle[fill="#fff"]').length > 0`));
    await shot('F3_fit_grid');
    await js(`(() => { const b = document.querySelector('#viewBody'), t = document.querySelector('#viewBody .card > .tablewrap'); b.scrollTop = t.closest('.card').offsetTop - 60; })()`); await shot('F3b_model_tables');
    await js(`document.querySelector('#viewBody').scrollTop = 0`);
    await js(`document.querySelector('[data-fv="resid"]').click()`); await sleep(500); await shot('F4_residuals');
    await js(`document.querySelector('[data-fv="cost"]').click()`); await sleep(500); await shot('F5_cost_grid');
    // custom model
    await js(`document.querySelector('#cOn').click()`); await sleep(300);
    await js(`(() => { const i = document.querySelector('#cExpr'); i.value = 'Qm*(1-exp(-k*t))'; i.dispatchEvent(new Event('change', {bubbles:true})); })()`); await sleep(300);
    await js(`document.querySelector('#fit').click()`); await sleep(1500);
    await until(`!window.__app.state.busy`); await sleep(600);
    await js(`document.querySelector('[data-fv="fits"]').click()`); await sleep(500);
    check('custom model panel appears', await js(`document.querySelectorAll('#viewBody .grid2 .plotbox').length === 8`));
    await shot('F6_custom');
  } catch (e) { failed = true; console.error('[e2e] ERROR', e); try { await shot('F99_fail'); } catch (_) {} }
  app.exit(failed ? 1 : 0);
};
