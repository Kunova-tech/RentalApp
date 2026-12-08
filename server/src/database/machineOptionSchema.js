export async function initializeMachineOptionSchema(db) {
  const [tables] = await db.execute("SHOW TABLES LIKE 'machine_options'")
  await db.execute(`CREATE TABLE IF NOT EXISTS machine_options (
    kind VARCHAR(5) NOT NULL,
    name VARCHAR(120) NOT NULL,
    option_value VARCHAR(16) NULL DEFAULT NULL,
    PRIMARY KEY (kind, name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
  const [columns] = await db.execute('SHOW COLUMNS FROM machine_options')
  if (!columns.some((column) => column.Field === 'option_value')) {
    await db.execute('ALTER TABLE machine_options ADD COLUMN option_value VARCHAR(16) NULL DEFAULT NULL')
  }
  const legacyDeletionFlag = columns.some((column) => column.Field === 'is_deleted')
  if (!tables.length || legacyDeletionFlag) {
    // Import historical choices once; never recreate deleted options on restart.
    // INSERT IGNORE preserves legacy deletion flags until those rows are removed.
    await db.execute(`INSERT IGNORE INTO machine_options (kind, name)
      SELECT 'type', machine_type FROM machines
      UNION SELECT 'brand', brand FROM machines
      UNION SELECT 'model', model FROM machines`)
  }
  if (legacyDeletionFlag) {
    await db.execute('DELETE FROM machine_options WHERE is_deleted = 1')
    await db.execute('ALTER TABLE machine_options DROP COLUMN is_deleted')
  }
}
