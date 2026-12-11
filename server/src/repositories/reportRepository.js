import { formatProcessNumber } from '../utils/processNumbers.js'

export function reportJson(row) {
  const snapshot = typeof row.snapshot === 'string' ? JSON.parse(row.snapshot) : row.snapshot
  return {
    ...snapshot,
    id: row.id,
    processNumber: row.process_label ?? formatProcessNumber(row.process_number),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    deletedAt: row.deleted_at instanceof Date ? row.deleted_at.toISOString() : row.deleted_at ?? null,
    deletedBy: typeof row.deleted_by === 'string' ? JSON.parse(row.deleted_by) : row.deleted_by ?? null,
  }
}
export async function deleteProcessInTransaction(connection, id, requireReport = false, user = null) {
  const [reports] = await connection.execute('SELECT * FROM process_reports WHERE id = ? FOR UPDATE', [id])
  if (requireReport && !reports[0]) throw Object.assign(new Error('Report not found.'), { status: 404 })
  const [result] = await connection.execute('DELETE FROM processes WHERE id = ?', [id])
  // Keep the original actor and timestamp when a deletion is retried.
  const actor = user ? JSON.stringify({ id: user.id ?? null, name: user.name ?? '' }) : null
  await connection.execute(`UPDATE process_reports SET
    deleted_by = CASE WHEN deleted_at IS NULL THEN ? ELSE deleted_by END,
    deleted_at = COALESCE(deleted_at, CURRENT_TIMESTAMP(3)) WHERE id = ?`, [actor, id])
  let report
  if (requireReport) {
    const [rows] = await connection.execute('SELECT * FROM process_reports WHERE id = ?', [id])
    report = reportJson(rows[0])
  }
  return { removed: result.affectedRows > 0, report }
}

export async function deleteProcessWithReport(db, id, requireReport = false, user = null) {
  const connection = await db.getConnection()
  try {
    await connection.beginTransaction()
    const result = await deleteProcessInTransaction(connection, id, requireReport, user)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally { connection.release() }
}

export function createReportRepository(db) {
  return {
    async remove(id, user) {
      return (await deleteProcessWithReport(db, id, true, user)).report
    },
    async list() {
      const [rows] = await db.execute('SELECT * FROM process_reports ORDER BY created_at DESC, process_number DESC, id DESC')
      return rows.map(reportJson)
    },
  }
}
