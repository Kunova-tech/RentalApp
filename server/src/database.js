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
    await db.execute(`
      CREATE TABLE IF NOT EXISTS customers (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        phone VARCHAR(40) NOT NULL DEFAULT '',
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `)
    // Add missing fields to the original two-field table without changing existing records.
    const [columns] = await db.execute('SHOW COLUMNS FROM customers')
    const existing = new Set(columns.map((column) => column.Field))
    const additions = {
      location: "VARCHAR(255) NOT NULL DEFAULT ''",
      company: "VARCHAR(255) NOT NULL DEFAULT ''",
      company_no: "VARCHAR(120) NOT NULL DEFAULT ''",
      company_location: "VARCHAR(255) NOT NULL DEFAULT ''",
      rep: "VARCHAR(120) NOT NULL DEFAULT ''",
      rep_phone: "VARCHAR(40) NOT NULL DEFAULT ''",
      deleted_at: 'TIMESTAMP(3) NULL DEFAULT NULL',
    }
    const missing = Object.entries(additions).filter(([column]) => !existing.has(column))
    if (missing.length) {
      await db.execute(`ALTER TABLE customers ${missing.map(([column, definition]) => `ADD COLUMN ${column} ${definition}`).join(', ')}`)
    }
    await db.execute(`
      CREATE TABLE IF NOT EXISTS machines (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        supplier VARCHAR(255) NOT NULL,
        machine_condition VARCHAR(4) NOT NULL,
        cost DECIMAL(12,2) NOT NULL,
        machine_type VARCHAR(40) NOT NULL,
        brand VARCHAR(120) NOT NULL,
        model VARCHAR(120) NOT NULL,
        frp_value DECIMAL(12,2) NULL,
        tes_no VARCHAR(80) NOT NULL,
        unit_no VARCHAR(120) NOT NULL,
        engine_no VARCHAR(120) NOT NULL DEFAULT '',
        serial_no VARCHAR(120) NOT NULL DEFAULT '',
        deleted_at TIMESTAMP(3) NULL DEFAULT NULL,
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        UNIQUE KEY machines_tes_no (tes_no),
        UNIQUE KEY machines_unit_no (unit_no)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `)
    return db
  } catch (error) {
    await db.end()
    throw error
  }
}
