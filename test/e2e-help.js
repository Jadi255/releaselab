module.exports = async (win, app) => {
  const js = (c) => win.webContents.executeJavaScript(c); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const check = (n, ok) => console.log(`[e2e] ${ok ? 'PASS' : 'FAIL'} ${n}`);
  try {
    await sleep(800);
    await js(`document.getElementById('btnHelp').click()`);
    check('help menu lists 3 items', await js(`document.querySelectorAll('#menu button[data-help]').length === 3`));
    await js(`document.querySelector('#menu button[data-help=cost]').click()`); await sleep(200);
    check('cost help names C′ and has no TCR, T or reading', await js(`!/TCR|Undetermined|Type I/.test(dlgBody.innerText) && /C′/.test(dlgBody.innerText) && !/TCS/.test(dlgBody.innerText) && !document.getElementById('dlg').hidden`));
    await js(`document.getElementById('dlgClose').click()`);
    await js(`document.getElementById('btnAbout').click()`);
    check('about menu lists 3 items', await js(`document.querySelectorAll('#menu button[data-about]').length === 3`));
    await js(`document.querySelector('#menu button[data-about=license]').click()`); await sleep(400);
    check('license text is Apache 2.0 with our copyright', await js(`/Apache License/.test(dlgBody.innerText) && /Version 2.0/.test(dlgBody.innerText) && /Jehad Nasereddin/.test(dlgBody.innerText)`));
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))`);
    check('Esc closes the dialog', await js(`document.getElementById('dlg').hidden`));
    await js(`document.getElementById('btnAbout').click(); document.querySelector('#menu button[data-about=about]').click()`); await sleep(200);
    check('about shows version', await js(`/ReleaseLab \\d+\\.\\d+\\.\\d+/.test(dlgBody.innerText)`));
  } catch (e) { check('help e2e ran: ' + e.message, false); }
  app.quit();
};
