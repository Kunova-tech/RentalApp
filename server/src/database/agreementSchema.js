export async function initializeAgreementSchema(db) {
  await db.execute(`CREATE TABLE IF NOT EXISTS agreement_counter (
    id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    next_number BIGINT UNSIGNED NOT NULL
  ) ENGINE=InnoDB`)
  await db.execute('INSERT IGNORE INTO agreement_counter (id, next_number) VALUES (1, 1)')
  await db.execute(`CREATE TABLE IF NOT EXISTS agreement_numbers (
    request_id CHAR(36) NOT NULL PRIMARY KEY,
    number BIGINT UNSIGNED NOT NULL UNIQUE,
    kind ENUM('rental', 'return') NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB`)
}
