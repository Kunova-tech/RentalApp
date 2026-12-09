const { app, BrowserWindow, dialog, utilityProcess } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { activateWindows } = require('./activation.cjs')

app.setName('RentalApp')
let backend
let window
let stopping = false
let cleanedUp = false

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.whenReady().then(start).catch((error) => {
    dialog.showErrorBox('RentalApp could not start', error.message)
    app.quit()
  })
}

async function databaseConfig() {
  if (!app.isPackaged) {
    const file = path.join(app.getAppPath(), 'server', '.env')
    if (fs.existsSync(file)) return file
    throw new Error('Create server/.env with your local MySQL connection settings first.')
  }
  const directory = path.join(app.getPath('userData'), 'config')
  const file = path.join(directory, 'database.env')
  if (fs.existsSync(file)) return file
  await dialog.showMessageBox({ type: 'info', title: 'MySQL configuration', message: 'Select the .env file containing this computer\'s MySQL connection settings. It will be stored separately from the installed application.' })
  const selection = await dialog.showOpenDialog({ title: 'Select MySQL configuration', properties: ['openFile'], filters: [{ name: 'Configuration', extensions: ['env'] }, { name: 'All files', extensions: ['*'] }] })
  if (selection.canceled) throw new Error('MySQL configuration was not selected.')
  fs.mkdirSync(directory, { recursive: true })
  fs.copyFileSync(selection.filePaths[0], file)
  return file
}

async function start() {
  let licensePath
  if (app.isPackaged && process.platform === 'win32') {
    licensePath = await activateWindows()
    if (!licensePath) {
      app.quit()
      return
    }
  }
  const config = await databaseConfig()
  const runtime = app.isPackaged ? path.join(process.resourcesPath, 'runtime') : app.getAppPath()
  const ready = new Promise((resolve, reject) => {
    backend = utilityProcess.fork(path.join(__dirname, 'backend.mjs'), [], {
      serviceName: 'RentalApp API', stdio: 'pipe',
      env: { ...process.env, RENTAL_DESKTOP_CONFIG: config, RENTAL_DESKTOP_RUNTIME: runtime,
        RENTAL_DESKTOP_DIST: path.join(app.getAppPath(), 'dist'),
        RENTAL_DESKTOP_LICENSE: licensePath || '' },
    })
    const timer = setTimeout(() => reject(new Error('MySQL startup timed out. Check that MySQL Server is running and the configured database exists.')), 60000)
    backend.stdout?.on('data', (chunk) => process.stdout.write(chunk))
    backend.stderr?.on('data', (chunk) => process.stderr.write(chunk))
    backend.on('message', (message) => {
      if (message.type === 'ready') { clearTimeout(timer); resolve(message.url) }
      if (message.type === 'error') { clearTimeout(timer); reject(new Error(message.message)) }
    })
    backend.on('exit', (code) => {
      clearTimeout(timer)
      backend = null
      reject(new Error(`The local backend stopped (code ${code}).`))
      if (!stopping && window) {
        dialog.showErrorBox('RentalApp backend stopped', 'Close and reopen RentalApp. Check that MySQL Server is running.')
        app.quit()
      }
    })
  })
  const url = await ready
  if (stopping) return
  window = new BrowserWindow({ width: 1440, height: 960, minWidth: 960, minHeight: 640,
    title: 'RentalApp', show: false, autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  })
  const origin = new URL(url).origin
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, target) => {
    if (new URL(target).origin !== origin) event.preventDefault()
  })
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  window.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !details.url.startsWith(`${origin}/`) && !/^(data|blob):/.test(details.url) })
  })
  window.once('ready-to-show', () => window.show())
  window.on('closed', () => { window = null })
  await window.loadURL(`${url}/login`)
}

app.on('window-all-closed', () => app.quit())
app.on('before-quit', (event) => {
  if (cleanedUp || !backend) return
  event.preventDefault()
  if (stopping) return
  stopping = true
  const child = backend
  const timer = setTimeout(() => { child.kill(); cleanedUp = true; app.quit() }, 5000)
  child.once('exit', () => { clearTimeout(timer); cleanedUp = true; app.quit() })
  child.postMessage({ type: 'shutdown' })
})
