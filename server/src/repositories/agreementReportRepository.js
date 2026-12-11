import { isProcessId } from '../validators/processValidator.js'
import { deleteProcessInTransaction } from './reportRepository.js'

const jsonValue = (value) => typeof value === 'string' ? JSON.parse(value) : value
const timestamp = (value) => value instanceof Date ? value.toISOString() : value ?? null

export function agreementReportJson(row) {
  const snapshot = jsonValue(row.snapshot) || {}
  const values = snapshot.values || {}
  const total = snapshot.totals?.total
  return {
    id: row.id, kind: row.kind, number: row.number,
    processIds: jsonValue(row.process_ids) ?? [...new Set((snapshot.items || []).map((item) => item.process?.processNumber).filter(Boolean))],
    customer: values.customer || '',
    units: [...new Set((snapshot.items || []).map((item) => item.unit).filter(Boolean))],
    hireFrom: values.hireFrom || '', hireTo: values.hireTo || '',
    total: total == null || total === '' || !Number.isFinite(Number(total)) ? null : Number(total),
    createdAt: timestamp(row.created_at), createdBy: jsonValue(row.created_by) ?? null,
    deletedAt: timestamp(row.deleted_at), deletedBy: jsonValue(row.deleted_by) ?? null,
  }
}
export function createAgreementReportRepository(db) {
  return {
    async list() {
      const [rows] = await db.execute('SELECT * FROM agreement_reports ORDER BY created_at DESC, id DESC')
      return rows.map(agreementReportJson)
    },
    async remove(id, user, authorizeDelete) {
      const connection = await db.getConnection()
      try {
        await connection.beginTransaction()
        const [rows] = await connection.execute('SELECT * FROM agreement_reports WHERE id = ? FOR UPDATE', [id])
        const [report] = rows
        if (!report) throw Object.assign(new Error('Agreement report not found.'), { status: 404 })
        authorizeDelete?.(report.kind)
        if (report.kind === 'rental' && !report.deleted_at) {
          const snapshot = jsonValue(report.snapshot)
          const ids = new Set((snapshot?.items ?? []).map((item) => item.process?.id)
            .filter(isProcessId).map((processId) => processId.toLowerCase()))
          for (const processId of [...ids].sort()) {
            await deleteProcessInTransaction(connection, processId, false, user)
          }
        }
        const table = report.kind === 'return' ? 'return_agreements' : 'agreements'
        await connection.execute(`DELETE FROM ${table} WHERE id = ?`, [id])
        const actor = JSON.stringify({ id: user.id, name: user.name || '' })
        await connection.execute(`UPDATE agreement_reports SET
          deleted_by = CASE WHEN deleted_at IS NULL THEN ? ELSE deleted_by END,
          deleted_at = COALESCE(deleted_at, CURRENT_TIMESTAMP(3)) WHERE id = ?`, [actor, id])
        const [updated] = await connection.execute('SELECT * FROM agreement_reports WHERE id = ?', [id])
        await connection.commit()
        return agreementReportJson(updated[0])
      } catch (error) {
        await connection.rollback()
        throw error
      } finally { connection.release() }
    },
  }
}
