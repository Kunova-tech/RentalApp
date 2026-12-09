const { app, clipboard, dialog } = require('electron')
const { randomUUID } = require('node:crypto')
const { mkdir, rename, rm, writeFile } = require('node:fs/promises')
const path = require('node:path')
const { getWindowsDeviceId, readVerifiedLicense } = require('./license.cjs')

async function activateWindows() {
  const directory = path.join(app.getPath('userData'), 'config')
  const licensePath = path.join(directory, 'rental.license')
  const deviceId = await getWindowsDeviceId()
  let status = 'Import the license file issued for this device.'
  try {
    await readVerifiedLicense(licensePath, deviceId)
    return licensePath
  } catch (error) {
    if (error.code !== 'ENOENT') status = error.message
  }

  while (true) {
    const { response } = await dialog.showMessageBox({
      title: 'RentalApp Activation',
      message: 'Activate RentalApp',
      detail: `Device ID: ${deviceId}\n\n${status}\nNo internet connection is required.`,
      buttons: ['Import License…', 'Copy Device ID', 'Exit'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    })
    if (response === 2) return null
    if (response === 1) {
      clipboard.writeText(deviceId)
      status = 'Device ID copied. Send it to your license provider.'
      continue
    }
    const selection = await dialog.showOpenDialog({
      title: 'Import RentalApp License',
      properties: ['openFile'],
      filters: [{ name: 'RentalApp License', extensions: ['license'] }],
    })
    if (selection.canceled) continue
    try {
      const document = await readVerifiedLicense(selection.filePaths[0], deviceId)
      await mkdir(directory, { recursive: true })
      const temporaryPath = path.join(directory, `rental-${randomUUID()}.tmp`)
      try {
        await writeFile(temporaryPath, document, { flag: 'wx' })
        await rename(temporaryPath, licensePath)
      } finally {
        await rm(temporaryPath, { force: true })
      }
      return licensePath
    } catch (error) {
      status = error.code ? 'Could not read or save the license file. Check file permissions and try again.' : error.message
    }
  }
}

module.exports = { activateWindows }
