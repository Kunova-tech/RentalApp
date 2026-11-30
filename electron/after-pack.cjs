const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const { pathToFileURL } = require('node:url')

module.exports = async function verifyDesktopPackage(context) {
  const resources = context.electronPlatformName === 'darwin'
    ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : path.join(context.appOutDir, 'resources')
  const runtime = path.join(resources, 'runtime')
  const connection = path.join(runtime, 'server/src/database/connection.js')
  const requireBackend = createRequire(connection)
  const dependencyRoot = path.join(runtime, 'server/node_modules') + path.sep
  let driver
  try {
    driver = requireBackend.resolve('mysql2/promise')
    if (!driver.startsWith(dependencyRoot)) throw new Error('Driver resolved outside the packaged backend.')
    requireBackend('mysql2/promise') // Also check that the driver's transitive dependencies load.
  } catch (error) {
    throw new Error(`Desktop package is missing MySQL dependencies. Run npm --prefix server ci, then rebuild. ${error.message}`)
  }
  for (const file of ['server/src/app.js', 'src/utils/customers.js', 'src/utils/machines.js', 'src/utils/processes.js', 'src/constants/machineTypes.js']) {
    if (!fs.existsSync(path.join(runtime, file))) throw new Error(`Desktop package is missing ${file}`)
  }
  if (fs.existsSync(path.join(runtime, 'server/.env'))) throw new Error('Desktop package must not contain server/.env.')
  await import(pathToFileURL(path.join(runtime, 'server/src/app.js')).href)
  console.log('Desktop package verified: MySQL driver and shared modules are present; server/.env is excluded.')
}
