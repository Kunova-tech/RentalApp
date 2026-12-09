import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadEnvFile } from 'node:process'
import { createDesktopHandler } from './static-server.cjs'
import { getWindowsDeviceId, readVerifiedLicense } from './license.cjs'

let db
let server
async function shutdown() {
  if (server) {
    server.closeIdleConnections()
    await new Promise((resolve) => server.close(resolve))
  }
  await db?.end()
  process.exit(0)
}
process.parentPort?.on('message', ({ data }) => {
  if (data?.type === 'shutdown') shutdown().catch(() => process.exit(1))
})

try {
  if (process.platform === 'win32' && fileURLToPath(import.meta.url).split(path.sep).includes('app.asar')) {
    try {
      const deviceId = await getWindowsDeviceId()
      await readVerifiedLicense(process.env.RENTAL_DESKTOP_LICENSE, deviceId)
    } catch (error) {
      throw Object.assign(new Error('The local backend could not verify the RentalApp license.', { cause: error }), {
        code: 'LICENSE',
      })
    }
  }
  loadEnvFile(process.env.RENTAL_DESKTOP_CONFIG)
  const runtime = process.env.RENTAL_DESKTOP_RUNTIME
  const { openDatabase } = await import(pathToFileURL(path.join(runtime, 'server/src/database/connection.js')).href)
  const { createApp } = await import(pathToFileURL(path.join(runtime, 'server/src/app.js')).href)
  db = await openDatabase()
  let origin
  server = createApp(db, { handlePage: createDesktopHandler(process.env.RENTAL_DESKTOP_DIST, () => origin) })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  origin = `http://127.0.0.1:${server.address().port}`
  process.parentPort?.postMessage({ type: 'ready', url: origin })
} catch (error) {
  try { await db?.end() } catch { /* Preserve the original startup error. */ }
  const missingModule = ['ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND'].includes(error.code)
  const message = error.code === 'LICENSE' ? error.message : missingModule
    ? `RentalApp is missing a required module (${error.code}). ${error.message}\nRebuild and reinstall the application with its backend dependencies.`
    : `Local MySQL startup failed (${error.code || 'configuration'}). Check MySQL Server, the database name and your connection settings.`
  console.error(message)
  process.parentPort?.postMessage({ type: 'error', message })
  process.exitCode = 1
}
