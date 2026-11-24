export async function initializeReportSchema(db) {
  // No foreign key: reports must survive deletion of their original process.
  await db.execute(`CREATE TABLE IF NOT EXISTS process_reports (
    id CHAR(36) NOT NULL PRIMARY KEY,
    snapshot JSON NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    deleted_at TIMESTAMP(3) NULL DEFAULT NULL,
    deleted_by JSON NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
  const [columns] = await db.execute('SHOW COLUMNS FROM process_reports')
  if (!columns.some((column) => column.Field === 'deleted_by')) {
    await db.execute('ALTER TABLE process_reports ADD COLUMN deleted_by JSON NULL')
  }
}
