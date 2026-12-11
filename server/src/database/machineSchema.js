export async function initializeMachineSchema(db) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS machines (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      supplier VARCHAR(255) NOT NULL,
      machine_condition VARCHAR(4) NOT NULL,
      cost DECIMAL(12,2) NOT NULL,
      purchase_date DATE NULL DEFAULT NULL,
      machine_type VARCHAR(40) NOT NULL,
      brand VARCHAR(120) NOT NULL,
      model VARCHAR(120) NOT NULL,
      frp_value DECIMAL(12,2) NULL,
      availability_override ENUM('checking', 'scrap') NULL DEFAULT NULL,
      tes_no VARCHAR(80) NOT NULL,
      tes_no_prefix VARCHAR(16) NULL DEFAULT NULL,
      unit_no VARCHAR(120) NOT NULL,
      engine_no VARCHAR(120) NOT NULL DEFAULT '',
      serial_no VARCHAR(120) NOT NULL DEFAULT '',
      deleted_at TIMESTAMP(3) NULL DEFAULT NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE KEY machines_tes_no (tes_no),
      UNIQUE KEY machines_unit_no (unit_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `)
  const [columns] = await db.execute('SHOW COLUMNS FROM machines')
  if (!columns.some((column) => column.Field === 'availability_override')) {
    await db.execute("ALTER TABLE machines ADD COLUMN availability_override ENUM('checking', 'scrap') NULL DEFAULT NULL")
    if (columns.some((column) => column.Field === 'is_broken')) {
      await db.execute("UPDATE machines SET availability_override = 'checking' WHERE is_broken = 1")
    }
  }
  if (!columns.some((column) => column.Field === 'purchase_date')) {
    await db.execute('ALTER TABLE machines ADD COLUMN purchase_date DATE NULL DEFAULT NULL')
  }
  if (!columns.some((column) => column.Field === 'tes_no_prefix')) {
    await db.execute('ALTER TABLE machines ADD COLUMN tes_no_prefix VARCHAR(16) NULL DEFAULT NULL')
  }
  await db.execute(`
    CREATE TABLE IF NOT EXISTS machine_service_history (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      machine_id INT UNSIGNED NOT NULL,
      service_date DATE NOT NULL,
      remark VARCHAR(1000) NOT NULL,
      KEY machine_service_history_date (machine_id, service_date, id),
      FOREIGN KEY (machine_id) REFERENCES machines (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `)
}
