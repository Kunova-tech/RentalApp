export async function initializeReportSchema(db) {
  // No foreign key: reports must survive deletion of their original process.
  await db.execute(`CREATE TABLE IF NOT EXISTS process_reports (
    id CHAR(36) NOT NULL PRIMARY KEY,
    snapshot JSON NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    deleted_at TIMESTAMP(3) NULL DEFAULT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
}
