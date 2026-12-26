const { contextBridge, ipcRenderer, webUtils } = require('electron');
let lastNeedsPrompt = null;

contextBridge.exposeInMainWorld('desktopBridge', {
  isElectron: true,
  appVersion: process.argv.find(arg => arg.startsWith('--plainhand-version='))?.split('=')[1],
  listRecentFiles: () => ipcRenderer.invoke('desktop:list-recent-files'),
  openRecentFile: (id) => ipcRenderer.invoke('desktop:open-recent-file', id),
  clearRecentFiles: () => ipcRenderer.invoke('desktop:clear-recent-files'),
  setActiveFile: (id) => ipcRenderer.invoke('desktop:set-active-file', id),
  revealFile: () => ipcRenderer.invoke('desktop:reveal-file'),
  exportPDF: (options) => ipcRenderer.invoke('desktop:export-pdf', options),
  openFile: () => ipcRenderer.invoke('desktop:open-file'),
  // Only a file the person dropped or picked has a path here. The page never sees or supplies one.
  openDroppedFile: (file) => {
    const filePath = webUtils.getPathForFile(file);
    return filePath ? ipcRenderer.invoke('desktop:open-dropped-file', filePath) : Promise.resolve(null);
  },
  saveFile: (options) => ipcRenderer.invoke('desktop:save-file', options),
  writeFile: (options) => ipcRenderer.invoke('desktop:write-file', options),
  openRelativeFile: (options) => ipcRenderer.invoke('desktop:open-relative-file', options),
  readRelativeImage: (options) => ipcRenderer.invoke('desktop:read-relative-image', options),
  setUnsavedState: ({ needsPrompt } = {}) => {
    const next = needsPrompt === true;
    if (next === lastNeedsPrompt) return;
    ipcRenderer.sendSync('desktop:set-unsaved-state', next);
    lastNeedsPrompt = next;
  },
  setAppIconTheme: (dataUrl) => ipcRenderer.send('desktop:set-app-icon-theme', dataUrl),
  onMenuAction: (callback) => {
    if (typeof callback !== 'function') return () => {};

    const handler = (_event, action) => callback(action);
    ipcRenderer.on('menu:action', handler);

    return () => {
      ipcRenderer.removeListener('menu:action', handler);
    };
  },
  onOpenFile: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, filePath) => callback(filePath);
    ipcRenderer.on('open-file', handler);
    return () => {
      ipcRenderer.removeListener('open-file', handler);
    };
  }
});
