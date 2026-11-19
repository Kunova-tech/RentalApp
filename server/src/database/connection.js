import { getDatabaseConfig } from '../config/database.js'
import { initializeDatabase } from './initialize.js'

export async function openDatabase(env = process.env, createPool) {
  const config = getDatabaseConfig(env)
  const factory = createPool || (await import('mysql2/promise')).createPool
  const db = factory(config)
  try {
    await db.execute('SELECT 1')
    await initializeDatabase(db)
    return db
  } catch (error) {
    await db.end()
    throw error
  }
}
