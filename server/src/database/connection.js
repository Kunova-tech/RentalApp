import { getDatabaseConfig } from '../config/database.js'
import { initializeDatabase } from './initialize.js'

export async function openDatabase(env = process.env, createPool) {
  const config = getDatabaseConfig(env)
  const factory = createPool || (await import('mysql2/promise')).createPool
  const db = factory(config)
  try {
    // mysql2's timezone option controls parsing, not the MySQL session timezone.
    // Match every pooled session to the UTC parser, including replacement connections.
    db.on('connection', (connection) => {
      connection.query("SET time_zone = '+00:00'", (error) => {
        if (error) connection.destroy()
      })
    })
    await db.execute('SELECT 1')
    await initializeDatabase(db)
    return db
  } catch (error) {
    await db.end()
    throw error
  }
}
