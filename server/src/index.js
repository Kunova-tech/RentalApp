import { createApp } from './app.js'
import { openDatabase } from './database.js'

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3001)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.')
}

let db
try {
  db = await openDatabase()
} catch (error) {
  console.error(`MySQL connection failed (${error.code || 'configuration error'}).`)
  console.error('Check DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME in server/.env; ensure MySQL is running and the database exists.')
  process.exit(1)
}
const server = createApp(db).listen(port, host, () => {
  console.log(`RentalApp API: http://${host}:${port}/api/health`)
  console.log('Local MySQL database connected.')
})

server.on('error', async (error) => {
  console.error(`Could not start API: ${error.message}`)
  await db.end()
  process.exitCode = 1
})

function shutdown() {
  server.close(async () => {
    await db.end()
  })
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
