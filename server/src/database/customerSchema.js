export async function initializeCustomerSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS customers (
      id CHAR(36) NOT NULL PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      phone VARCHAR(40) NOT NULL DEFAULT '',
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `)
  // Add missing fields to the original two-field table without changing existing records.
  const [columns] = await db.execute('SHOW COLUMNS FROM customers')
  const existing = new Set(columns.map((column) => column.Field))
  // Widen legacy numeric keys before assigning UUIDs. If startup is interrupted,
  // the next run completes any numeric keys still waiting to be converted.
  const idColumn = columns.find((column) => column.Field === 'id')
  if (idColumn && /int/i.test(idColumn.Type)) {
    await db.execute('ALTER TABLE customers MODIFY COLUMN id CHAR(36) NOT NULL')
  }
  await db.execute("UPDATE customers SET id = UUID() WHERE id REGEXP '^[0-9]+$'")
  const additions = {
    status: "ENUM('enable', 'disable') NOT NULL DEFAULT 'enable'",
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
}
