'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  info: invoke('app:info'),
  doc: invoke('app:doc'),
  validate: invoke('data:validate'),
  runMtc: invoke('mtc:run'),
  runFit: invoke('fit:run'),
  openProject: invoke('file:openProject'),
  pendingOpen: invoke('file:pendingOpen'),
  openPath: invoke('file:openPath'),
  onOpenPath: (fn) => ipcRenderer.on('openPath', (_e, f) => fn(f)),
  saveProject: invoke('file:saveProject'),
  importFile: invoke('file:import'),
  saveBinary: invoke('file:saveBinary'),
  exportXlsx: invoke('export:xlsx'),
  exportCsvFolder: invoke('export:csvFolder'),
  onProgress: (fn) => ipcRenderer.on('progress', (_e, p) => fn(p)),
  onMenu: (fn) => ipcRenderer.on('menu', (_e, m) => fn(m)),
});
