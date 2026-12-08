export async function initializeProcessSchema(db) {
  await db.execute(`CREATE TABLE IF NOT EXISTS processes (
    id CHAR(36) NOT NULL PRIMARY KEY,
    process_label VARCHAR(64) NULL,
    machine_id INT UNSIGNED NOT NULL,
    customer_id CHAR(36) NULL,
    price DECIMAL(14,2) NULL,
    rate DECIMAL(14,2) NULL,
    rate_unit VARCHAR(6) NULL,
    rental_date DATE NOT NULL,
    end_date DATE NULL,
    returned_at TIMESTAMP(3) NULL DEFAULT NULL,
    status ENUM('enable', 'disable') NOT NULL DEFAULT 'enable',
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(3),
    CONSTRAINT processes_machine_fk FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE RESTRICT,
    CONSTRAINT processes_customer_fk FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
    INDEX processes_machine_dates (machine_id, rental_date, end_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)

  // CREATE TABLE IF NOT EXISTS does not update an already-created table.
  const [columns] = await db.execute('SHOW COLUMNS FROM processes')
  const existing = new Set(columns.map((column) => column.Field))
  if (!existing.has('updated_at')) await db.execute('ALTER TABLE processes ADD COLUMN updated_at TIMESTAMP(3) NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(3)')
  if (!existing.has('returned_at')) await db.execute('ALTER TABLE processes ADD COLUMN returned_at TIMESTAMP(3) NULL DEFAULT NULL')
  if (!existing.has('customer_id')) await db.execute('ALTER TABLE processes ADD COLUMN customer_id CHAR(36) NULL, ADD CONSTRAINT processes_customer_fk FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT')
  if (!existing.has('price')) await db.execute('ALTER TABLE processes ADD COLUMN price DECIMAL(14,2) NULL')
  else if (columns.find((column) => column.Field === 'price')?.Type === 'decimal(12,2)') {
    await db.execute('ALTER TABLE processes MODIFY COLUMN price DECIMAL(14,2) NULL')
  }
  if (!existing.has('status')) await db.execute("ALTER TABLE processes ADD COLUMN status ENUM('enable', 'disable') NOT NULL DEFAULT 'enable'")
  if (!existing.has('rate')) await db.execute('ALTER TABLE processes ADD COLUMN rate DECIMAL(14,2) NULL')
  if (!existing.has('rate_unit')) await db.execute('ALTER TABLE processes ADD COLUMN rate_unit VARCHAR(6) NULL')
  if (!existing.has('end_date')) {
    if (existing.has('return_date')) {
      // Preserve the legacy return dates.
      await db.execute('ALTER TABLE processes RENAME COLUMN return_date TO end_date')
      if (columns.find((column) => column.Field === 'return_date')?.Null === 'NO') {
        await db.execute('ALTER TABLE processes MODIFY COLUMN end_date DATE NULL')
      }
    } else {
      // Older records have no known return date; do not invent one.
      await db.execute('ALTER TABLE processes ADD COLUMN end_date DATE NULL')
    }
  } else if (columns.find((column) => column.Field === 'end_date')?.Null === 'NO') {
    await db.execute('ALTER TABLE processes MODIFY COLUMN end_date DATE NULL')
  }
  for (const column of ['rental_time', 'return_time']) {
    if (!existing.has(column)) await db.execute(`ALTER TABLE processes ADD COLUMN ${column} TIME NULL`)
  }
}
