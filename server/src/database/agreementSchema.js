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
  await db.execute('CREATE TABLE IF NOT EXISTS return_agreements LIKE agreements')
  // Copy and remove legacy return documents atomically. Any conflicting ID or
  // number fails the transaction, keeping every original document intact.
  const [legacy] = await db.execute("SELECT id FROM agreements WHERE kind = 'return' LIMIT 1")
  if (legacy.length) {
    const connection = await db.getConnection()
    try {
      await connection.beginTransaction()
      await connection.execute(`INSERT INTO return_agreements
        (id, kind, number, snapshot, created_by, updated_by, created_at, updated_at)
        SELECT id, kind, number, snapshot, created_by, updated_by, created_at, updated_at
        FROM agreements WHERE kind = 'return'`)
      await connection.execute("DELETE FROM agreements WHERE kind = 'return'")
      await connection.commit()
    } catch (error) {
      await connection.rollback()
      throw error
    } finally {
      connection.release()
    }
  }
  await db.execute('DROP TABLE IF EXISTS agreement_numbers')
  await db.execute('DROP TABLE IF EXISTS agreement_counter')
}
