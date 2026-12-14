import { agreementProcessIds } from '../utils/agreementProcesses.js'

export async function initializeAgreementReportSchema(db) {
  // Retain report rows after the source agreement is removed.
  await db.execute(`CREATE TABLE IF NOT EXISTS agreement_reports (
    id CHAR(36) NOT NULL PRIMARY KEY,
    kind ENUM('rental', 'return') NOT NULL,
    number VARCHAR(120) NOT NULL,
    snapshot JSON NOT NULL,
    process_ids JSON NULL,
    created_by JSON NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NULL DEFAULT NULL,
    updated_by JSON NULL,
    deleted_at TIMESTAMP(3) NULL DEFAULT NULL,
    deleted_by JSON NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
  const [columns] = await db.execute('SHOW COLUMNS FROM agreement_reports')
  if (!columns.some((column) => column.Field === 'process_ids')) {
    await db.execute('ALTER TABLE agreement_reports ADD COLUMN process_ids JSON NULL')
  }
  if (!columns.some((column) => column.Field === 'updated_at')) {
    await db.execute('ALTER TABLE agreement_reports ADD COLUMN updated_at TIMESTAMP(3) NULL DEFAULT NULL')
  }
  if (!columns.some((column) => column.Field === 'updated_by')) {
    await db.execute('ALTER TABLE agreement_reports ADD COLUMN updated_by JSON NULL')
  }
  // Import existing saved documents once; never overwrite report history.
  for (const table of ['agreements', 'return_agreements']) {
    await db.execute(`INSERT INTO agreement_reports (id, kind, number, snapshot, created_by, created_at)
      SELECT a.id, a.kind, a.number, a.snapshot,
        JSON_OBJECT('id', a.created_by, 'name', COALESCE(e.name, '')), a.created_at
      FROM ${table} a LEFT JOIN employees e ON e.id = a.created_by
      WHERE NOT EXISTS (SELECT 1 FROM agreement_reports r WHERE r.id = a.id)`)
    await db.execute(`UPDATE agreement_reports SET
      updated_at = (SELECT a.updated_at FROM ${table} a WHERE a.id = agreement_reports.id),
      updated_by = (SELECT JSON_OBJECT('id', a.updated_by, 'name', COALESCE(e.name, ''))
        FROM ${table} a LEFT JOIN employees e ON e.id = a.updated_by WHERE a.id = agreement_reports.id)
      WHERE updated_at IS NULL AND deleted_at IS NULL AND EXISTS (
        SELECT 1 FROM ${table} a WHERE a.id = agreement_reports.id
        AND (a.updated_at > a.created_at OR a.updated_by <> a.created_by))`)
  }
  const [reports] = await db.execute('SELECT id, snapshot FROM agreement_reports WHERE process_ids IS NULL')
  for (const report of reports) {
    const snapshot = typeof report.snapshot === 'string' ? JSON.parse(report.snapshot) : report.snapshot
    const processIds = await agreementProcessIds(db, snapshot)
    await db.execute('UPDATE agreement_reports SET process_ids = ? WHERE id = ? AND process_ids IS NULL',
      [JSON.stringify(processIds), report.id])
  }
}
