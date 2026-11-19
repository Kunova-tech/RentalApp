export function getDatabaseConfig(env = process.env) {
  const port = Number(env.DB_PORT || 3306)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT must be an integer between 1 and 65535.')
  }
  return {
    host: env.DB_HOST || '127.0.0.1',
    port,
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'rentalapp',
    charset: 'utf8mb4',
    timezone: 'Z',
    connectionLimit: 5,
    connectTimeout: 10000,
  }
}

export async function openDatabase(env = process.env, createPool) {
  const config = getDatabaseConfig(env)
  const factory = createPool || (await import('mysql2/promise')).createPool
  const db = factory(config)
  try {
    await db.execute('SELECT 1')
    return db
  } catch (error) {
    await db.end()
    throw error
  }
}
