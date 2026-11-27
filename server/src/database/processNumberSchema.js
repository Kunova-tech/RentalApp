import { createProcessRepository } from '../repositories/processRepository.js'
import { processJson } from '../models/processModel.js'

export async function initializeProcessNumberSchema(db) {
  const [columns] = await db.execute('SHOW COLUMNS FROM process_reports')
  // Reports survive deletion, so their unique sequence never reuses deleted IDs.
  // MySQL also assigns numbers to existing reports when this column is added.
  if (!columns.some((column) => column.Field === 'process_number')) {
    await db.execute('ALTER TABLE process_reports ADD COLUMN process_number INT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE')
  }
  // Processes created before reporting was introduced also need permanent numbers.
  const rows = await createProcessRepository(db).list()
  rows.sort((a, b) => new Date(a.process_created_at) - new Date(b.process_created_at) || a.process_id.localeCompare(b.process_id))
  for (const row of rows) {
    if (row.process_number != null) continue
    await db.execute(`INSERT INTO process_reports (id, snapshot, created_at) VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE id = id`, [row.process_id, JSON.stringify(processJson(row)), row.process_created_at])
  }
}
