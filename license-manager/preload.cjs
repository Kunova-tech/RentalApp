const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('licenseManager', {
  keyStatus: () => ipcRenderer.invoke('key-status'),
  importKey: () => ipcRenderer.invoke('import-key'),
  issue: (customer, deviceId) => ipcRenderer.invoke('issue-license', customer, deviceId),
})
