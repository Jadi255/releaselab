'use strict';
const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const XLSX = require('xlsx');
const { runMtc, fitProfile, serializeResult } = require('./run');
const { toInputs, parseTable, newProfile } = require('../core/data');
const M = require('../core/mtc');
const { cleanRows } = require('../core/util');
const K = require('../core/kinetics');
const pkg = require('../../package.json');

let win = null;
let pendingOpen = null;                       // .rlab path given on the command line (double-click in Explorer)
const rlabArg = (argv) => argv.slice(1).find((a) => /\.rlab$/i.test(a) && fs.existsSync(a)) || null;
pendingOpen = rlabArg(process.argv);
const gotLock = process.env.DDSMTC_E2E ? true : app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', (_e, argv) => {
  const f = rlabArg(argv);
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); if (f) win.webContents.send('openPath', f); }
});
app.on('open-file', (e, f) => { e.preventDefault(); if (win) win.webContents.send('openPath', f); else pendingOpen = f; });

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 640, title: 'ReleaseLab', icon: path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..', 'build'), app.isPackaged ? 'icon.ico' : 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  if (process.env.DDSMTC_E2E) win.webContents.once('did-finish-load', () => require(path.resolve(process.env.DDSMTC_E2E))(win, app));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [
      { label: 'Open project...', accelerator: 'CmdOrCtrl+O', click: () => win.webContents.send('menu', 'open') },
      { label: 'Save project', accelerator: 'CmdOrCtrl+S', click: () => win.webContents.send('menu', 'save') },
      { label: 'Import data (csv/xlsx)...', accelerator: 'CmdOrCtrl+I', click: () => win.webContents.send('menu', 'import') },
      { type: 'separator' }, { role: 'quit' } ] },
    { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'Help', submenu: [
      { label: 'Quick start', click: () => win.webContents.send('menu', 'help:start') },
      { label: 'About ReleaseLab', click: () => win.webContents.send('menu', 'about:about') },
      { label: 'License (Apache 2.0)', click: () => win.webContents.send('menu', 'about:license') } ] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }] },
  ]));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ---- IPC ------------------------------------------------------------------------------------
ipcMain.handle('app:doc', (_e, name) => {
  if (!['LICENSE', 'NOTICE'].includes(name)) return '';
  const dir = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..');
  try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch (e) { return ''; }
});
ipcMain.handle('app:info', () => ({ version: pkg.version, defaults: M.DEFAULTS, models: Object.fromEntries(Object.entries(K.MODELS).map(([k, v]) => [k, v.name])), params: Object.fromEntries(Object.entries(K.MODELS).map(([k, v]) => [k, v.params])) }));

ipcMain.handle('data:validate', (_e, profiles) => profiles.map((p) => {
  const v = toInputs(p);
  return { id: p.id, ok: v.ok, errors: v.errors, warnings: v.warnings };
}));

ipcMain.handle('mtc:run', (_e, { profiles, settings }) => {
  const inputs = [], ids = [], problems = [];
  for (const p of profiles.filter((x) => x.include)) {
    const v = toInputs(p);
    if (!v.ok) problems.push({ id: p.id, name: p.name, errors: v.errors });
    else { inputs.push(v.inputs); ids.push(p.id); }
  }
  if (problems.length) return { problems };
  if (!inputs.length) return { problems: [{ id: null, name: '', errors: ['No profile is included.'] }] };
  const out = runMtc(inputs, settings);
  return {
    ids, settings: out.settings, cmp: out.cmp, desc: out.desc,
    results: out.results.map(serializeResult), inputs,
    software: `${pkg.name} ${pkg.version}`,
  };
});

ipcMain.handle('fit:run', (_e, { profile, models, opt, settings }) => {
  const v = toInputs(profile);
  if (!v.ok) return { problems: v.errors };
  const S = M.withDefaults(settings);
  return { result: fitProfile(v.inputs, models, opt, S), inputs: v.inputs };
});

ipcMain.handle('file:openProject', async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'ReleaseLab project', extensions: ['rlab', 'mtcproj', 'json'] }], properties: ['openFile'] });
  if (r.canceled) return null;
  return { path: r.filePaths[0], data: JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')) };
});

const readProject = (f) => ({ path: f, data: JSON.parse(fs.readFileSync(f, 'utf8')) });
ipcMain.handle('file:pendingOpen', () => { const f = pendingOpen; pendingOpen = null; return f ? readProject(f) : null; });
ipcMain.handle('file:openPath', (_e, f) => readProject(f));

ipcMain.handle('file:saveProject', async (_e, { data, path: p }) => {
  let target = p;
  if (!target) {
    const r = await dialog.showSaveDialog(win, { defaultPath: 'project.rlab', filters: [{ name: 'ReleaseLab project', extensions: ['rlab'] }] });
    if (r.canceled) return null;
    target = r.filePath;
  }
  fs.writeFileSync(target, JSON.stringify(data));
  return target;
});

ipcMain.handle('file:import', async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Tables', extensions: ['xlsx', 'xls', 'csv', 'tsv', 'txt'] }], properties: ['openFile'] });
  if (r.canceled) return null;
  const file = r.filePaths[0];
  const ext = path.extname(file).toLowerCase();
  let sheets;
  if (ext === '.xlsx' || ext === '.xls') {
    const wb = XLSX.readFile(file);
    sheets = wb.SheetNames.map((n) => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true }).map((row) => row.map((c) => (typeof c === 'number' ? c : String(c)))) }));
  } else {
    sheets = [{ name: path.basename(file), rows: parseTable(fs.readFileSync(file, 'utf8')) }];
  }
  return { file, sheets };
});

ipcMain.handle('file:saveBinary', async (_e, { defaultName, filters, base64, text }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: defaultName, filters });
  if (r.canceled) return null;
  if (text !== undefined) fs.writeFileSync(r.filePath, text, 'utf8');
  else fs.writeFileSync(r.filePath, Buffer.from(base64, 'base64'));
  return r.filePath;
});

// ---- Report export: CSV (one file per table) and xlsx (all tables) -----------------------
// NaN and Infinity cannot be stored in an Excel cell (Excel reports a corrupt file), so they are written as empty cells.
ipcMain.handle('export:xlsx', async (_e, { sheets, defaultName }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: defaultName || 'releaselab_results.xlsx', filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
  if (r.canceled) return null;
  const wb = XLSX.utils.book_new();
  const used = new Set();
  for (const [name, rows] of Object.entries(sheets)) {
    let nm = name.replace(/[\\/?*[\]:]/g, '_').slice(0, 31), k = 2;
    while (used.has(nm.toLowerCase())) { const suf = ` (${k++})`; nm = name.replace(/[\\/?*[\]:]/g, '_').slice(0, 31 - suf.length) + suf; }
    used.add(nm.toLowerCase());
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cleanRows(rows)), nm);
  }
  XLSX.writeFile(wb, r.filePath);
  return r.filePath;
});

ipcMain.handle('export:csvFolder', async (_e, { files }) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return null;
  for (const [name, v] of Object.entries(files)) {
    if (typeof v === 'string') fs.writeFileSync(path.join(r.filePaths[0], name), v, 'utf8');
    else fs.writeFileSync(path.join(r.filePaths[0], name), Buffer.from(v.base64, 'base64'));
  }
  return r.filePaths[0];
});

ipcMain.handle('data:newProfile', (_e, name, mode) => newProfile(name, mode));
