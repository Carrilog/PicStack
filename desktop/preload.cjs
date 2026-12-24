const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('picstackDesktop', {
  isElectron: true,
  platform: process.platform,
  openDataFolder: () => ipcRenderer.invoke('picstack:open-data-folder'),
  openExtensionFolder: () => ipcRenderer.invoke('picstack:open-extension-folder'),
  getPaths: () => ipcRenderer.invoke('picstack:get-paths'),
  setTheme: (theme) => ipcRenderer.invoke('picstack:set-theme', theme),
  onThemeCommand: (callback) => {
    const listener = (_event, theme) => {
      if (typeof callback === 'function') callback(theme);
    };
    ipcRenderer.on('picstack:set-theme', listener);
    return () => ipcRenderer.removeListener('picstack:set-theme', listener);
  },
});
