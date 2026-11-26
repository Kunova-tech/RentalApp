export async function initializeAgreementReportSchema(db) {
  // Retain report rows after the source agreement is removed.
  await db.execute(`CREATE TABLE IF NOT EXISTS agreement_reports (
    id CHAR(36) NOT NULL PRIMARY KEY,
    kind ENUM('rental', 'return') NOT NULL,
    number VARCHAR(120) NOT NULL,
    snapshot JSON NOT NULL,
    created_by JSON NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    deleted_at TIMESTAMP(3) NULL DEFAULT NULL,
    deleted_by JSON NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
  // Import existing saved documents once; never overwrite report history.
  for (const table of ['agreements', 'return_agreements']) {
    await db.execute(`INSERT INTO agreement_reports (id, kind, number, snapshot, created_by, created_at)
      SELECT a.id, a.kind, a.number, a.snapshot,
        JSON_OBJECT('id', a.created_by, 'name', COALESCE(e.name, '')), a.created_at
      FROM ${table} a LEFT JOIN employees e ON e.id = a.created_by
      WHERE NOT EXISTS (SELECT 1 FROM agreement_reports r WHERE r.id = a.id)`)
  }
}
