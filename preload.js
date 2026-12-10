const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isElectron: true,
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
});
