const { app, BrowserWindow, dialog, ipcMain } = require('electron')
const { existsSync, readFileSync, writeFileSync } = require('node:fs')
const path = require('node:path')

const runtime = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..')
const { defaultKeyPath, issueLicense, signingKeyFromPem } = require(path.join(runtime, 'scripts/issue-license.cjs'))
const { deviceIdPattern } = require(path.join(runtime, 'electron/license.cjs'))

function filenameFor(customer) {
  const stem = customer.trim().toLowerCase().replace(/\s+/g, '_')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/\.+$/, '') || 'rentalapp'
  const reserved = /^(?:con|prn|aux|nul|(?:com|lpt)[1-9\u00b9\u00b2\u00b3])(?:\.|$)/.test(stem)
  return `${reserved ? '_' : ''}${stem}-rental.license`
}

function openManager() {
  const importedKeyPath = path.join(app.getPath('userData'), 'rentalapp-license-private.pem')
  const keyPath = () => existsSync(importedKeyPath) ? importedKeyPath : defaultKeyPath
  const window = new BrowserWindow({
    width: 530,
    height: 570,
    minWidth: 460,
    minHeight: 480,
    show: false,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  ipcMain.handle('key-status', () => existsSync(keyPath()))
  ipcMain.handle('import-key', async () => {
    const selected = await dialog.showOpenDialog(window, {
      title: 'Import company signing key',
      properties: ['openFile'],
      filters: [{ name: 'PEM key', extensions: ['pem'] }],
    })
    if (selected.canceled) return {}
    try {
      const pem = readFileSync(selected.filePaths[0])
      signingKeyFromPem(pem)
      writeFileSync(importedKeyPath, pem, { flag: 'wx', mode: 0o600 })
      return { ready: true }
    } catch (error) {
      return { error: error.code === 'EEXIST' ? 'A signing key is already installed.' : error.message }
    }
  })
  ipcMain.handle('issue-license', async (_event, customer, deviceId) => {
    if (typeof customer !== 'string' || !customer.trim() || customer.length > 200 || !deviceIdPattern.test(deviceId)) {
      return { error: 'Enter a customer name and the full Device ID.' }
    }
    if (!existsSync(keyPath())) return { error: 'Import the company signing key first.' }
    const selection = await dialog.showSaveDialog(window, {
      title: 'Save RentalApp license',
      defaultPath: path.join(app.getPath('documents'), filenameFor(customer)),
      filters: [{ name: 'RentalApp license', extensions: ['license'] }],
    })
    if (selection.canceled) return {}
    try {
      issueLicense(customer, deviceId, selection.filePath, keyPath())
      return { saved: selection.filePath }
    } catch (error) {
      return { error: error.code === 'EEXIST' ? 'A file with that name already exists. Choose a different filename.' : error.message }
    }
  })

  window.once('ready-to-show', () => window.show())
  window.loadFile('index.html')
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows()
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.whenReady().then(openManager)
  app.on('window-all-closed', () => app.quit())
} else {
  app.quit()
}
