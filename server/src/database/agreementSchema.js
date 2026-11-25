export async function initializeAgreementSchema(db) {
  await db.execute(`CREATE TABLE IF NOT EXISTS agreement_defaults (
    kind ENUM('rental', 'return') NOT NULL PRIMARY KEY,
    configuration JSON NOT NULL,
    updated_by VARCHAR(120) NOT NULL,
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB`)
  await db.execute(`CREATE TABLE IF NOT EXISTS agreements (
    id CHAR(36) NOT NULL PRIMARY KEY,
    kind ENUM('rental', 'return') NOT NULL,
    number VARCHAR(120) NOT NULL,
    snapshot JSON NOT NULL,
    created_by VARCHAR(120) NOT NULL,
    updated_by VARCHAR(120) NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY agreements_kind_number (kind, number)
  ) ENGINE=InnoDB`)
  await db.execute('DROP TABLE IF EXISTS agreement_numbers')
  await db.execute('DROP TABLE IF EXISTS agreement_counter')
}
