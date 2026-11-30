const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

function reportStartError(error) {
  console.error(`Electron could not start: ${error.message}`)
  if (error.code === 'UNKNOWN' || /spawn UNKNOWN/.test(error.message)) {
    console.error('The runtime exists, but Windows could not launch it. Application Control may be blocking electron.exe.')
    console.error('To see the Windows error, run in PowerShell: & .\\node_modules\\electron\\dist\\electron.exe --version')
    console.error('If Windows reports an Application Control policy block, contact the device administrator to approve a trusted Electron runtime.')
  } else {
    console.error('If the runtime download is incomplete, run: node node_modules/electron/install.js')
  }
  process.exitCode = 1
}

try {
  const executable = require('electron')
  if (!fs.existsSync(executable)) throw new Error(`Electron executable was not found: ${executable}`)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(executable, [path.resolve(__dirname, '..')], { stdio: ['ignore', 'pipe', 'pipe'], env, windowsHide: true })
  child.stdout.on('data', (chunk) => process.stdout.write(chunk))
  child.stderr.on('data', (chunk) => process.stderr.write(chunk))
  child.on('error', reportStartError)
  child.on('close', (code, signal) => {
    if (code !== 0) {
      const hex = Number.isInteger(code) ? ` (0x${(code >>> 0).toString(16).toUpperCase()})` : ''
      console.error(`Electron exited with code ${code}${hex}${signal ? `; signal: ${signal}` : ''}.`)
      console.error('For Electron diagnostic output, run in PowerShell: $env:ELECTRON_ENABLE_LOGGING="1"; npm.cmd run desktop:start')
    }
    process.exitCode = code === 0 ? 0 : 1
  })
} catch (error) {
  reportStartError(error)
}
