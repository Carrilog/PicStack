const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('picstackDesktop', {
  isElectron: true,
  platform: process.platform,
  openDataFolder: () => ipcRenderer.invoke('picstack:open-data-folder'),
  openExtensionFolder: () => ipcRenderer.invoke('picstack:open-extension-folder'),
  getPaths: () => ipcRenderer.invoke('picstack:get-paths'),
});
