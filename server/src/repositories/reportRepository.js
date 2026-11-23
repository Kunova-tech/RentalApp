export function reportJson(row) {
  const snapshot = typeof row.snapshot === 'string' ? JSON.parse(row.snapshot) : row.snapshot
  return {
    ...snapshot,
    id: row.id,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    deletedAt: row.deleted_at instanceof Date ? row.deleted_at.toISOString() : row.deleted_at ?? null,
  }
}

export async function deleteProcessWithReport(db, id, requireReport = false) {
  const connection = await db.getConnection()
  try {
    await connection.beginTransaction()
    const [reports] = await connection.execute('SELECT * FROM process_reports WHERE id = ? FOR UPDATE', [id])
    if (requireReport && !reports[0]) throw Object.assign(new Error('Report not found.'), { status: 404 })
    const [result] = await connection.execute('DELETE FROM processes WHERE id = ?', [id])
    await connection.execute('UPDATE process_reports SET deleted_at = COALESCE(deleted_at, CURRENT_TIMESTAMP(3)) WHERE id = ?', [id])
    let report
    if (requireReport) {
      const [rows] = await connection.execute('SELECT * FROM process_reports WHERE id = ?', [id])
      report = reportJson(rows[0])
    }
    await connection.commit()
    return { removed: result.affectedRows > 0, report }
  } catch (error) {
    await connection.rollback()
    throw error
  } finally { connection.release() }
}

export function createReportRepository(db) {
  return {
    async remove(id) {
      return (await deleteProcessWithReport(db, id, true)).report
    },
    async list() {
      const [rows] = await db.execute('SELECT * FROM process_reports ORDER BY created_at DESC, id DESC')
      return rows.map(reportJson)
    },
  }
}
