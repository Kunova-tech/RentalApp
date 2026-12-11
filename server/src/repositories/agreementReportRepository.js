import { isProcessId } from '../validators/processValidator.js'
import { deleteProcessInTransaction } from './reportRepository.js'

const jsonValue = (value) => typeof value === 'string' ? JSON.parse(value) : value
const timestamp = (value) => value instanceof Date ? value.toISOString() : value ?? null
const processIdsIn = (snapshot) => [...new Set((snapshot?.items ?? []).map((item) => item.process?.id)
  .filter(isProcessId).map((id) => id.toLowerCase()))]

async function restoreRentalStatus(connection, id, agreementId, previousState) {
  if (previousState?.wasReturned) return
  const [rows] = await connection.execute('SELECT machine_id FROM processes WHERE id = ?', [id])
  if (!rows.length) return
  const machineId = rows[0].machine_id
  await connection.execute('SELECT id FROM machines WHERE id = ? FOR UPDATE', [machineId])
  const [processes] = await connection.execute('SELECT status, returned_at FROM processes WHERE id = ? FOR UPDATE', [id])
  if (!processes[0]?.returned_at) return
  const item = JSON.stringify([{ process: { id } }])
  const [otherReturns] = await connection.execute(`SELECT id FROM return_agreements
    WHERE id <> ? AND JSON_CONTAINS(snapshot, ?, '$.items') LIMIT 1`, [agreementId, item])
  if (otherReturns.length) return
  const [active] = await connection.execute(`SELECT id FROM processes
    WHERE machine_id = ? AND id <> ? AND status = 'enable' AND returned_at IS NULL LIMIT 1 FOR UPDATE`, [machineId, id])
  if (processes[0].status === 'enable' && active.length) {
    throw Object.assign(new Error('This machine has an active rental. Resolve it before deleting this Return Agreement.'), { status: 409 })
  }
  await connection.execute(`UPDATE processes SET returned_at = NULL, ${previousState ? 'end_date = ?,' : ''}
    updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, previousState ? [previousState.endDate, id] : [id])
}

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
      const returns = new Map(rows.filter((row) => row.kind === 'return' && !row.deleted_at).map((row) => {
        const snapshot = jsonValue(row.snapshot)
        return [row.id, processIdsIn(snapshot).filter((id) => !snapshot.previousReturnStates?.[id]?.wasReturned)]
      }))
      const ids = [...new Set([...returns.values()].flat())]
      if (!ids.length) return rows.map(agreementReportJson)

      const [[conflicts], [savedReturns]] = await Promise.all([
        db.execute(`SELECT p.id FROM processes p
          WHERE p.id IN (${ids.map(() => '?').join(', ')}) AND p.status = 'enable' AND p.returned_at IS NOT NULL
          AND EXISTS (SELECT 1 FROM processes active WHERE active.machine_id = p.machine_id
            AND active.status = 'enable' AND active.returned_at IS NULL)`, ids),
        db.execute('SELECT id, snapshot FROM return_agreements'),
      ])
      const conflictingIds = new Set(conflicts.map(({ id }) => id))
      const owners = new Map()
      for (const row of savedReturns) {
        for (const id of processIdsIn(jsonValue(row.snapshot))) {
          if (!conflictingIds.has(id)) continue
          const agreements = owners.get(id) ?? []
          agreements.push(row.id)
          owners.set(id, agreements)
        }
      }
      return rows.map((row) => {
        const deleteBlocked = returns.get(row.id)?.some((id) => conflictingIds.has(id) &&
          !owners.get(id)?.some((owner) => owner !== row.id))
        return { ...agreementReportJson(row), ...(deleteBlocked ? { deleteBlocked: true } : {}) }
      })
    },
    async remove(id, user, authorizeDelete) {
      const connection = await db.getConnection()
      try {
        await connection.beginTransaction()
        const [rows] = await connection.execute('SELECT * FROM agreement_reports WHERE id = ? FOR UPDATE', [id])
        const [report] = rows
        if (!report) throw Object.assign(new Error('Agreement report not found.'), { status: 404 })
        authorizeDelete?.(report.kind)
        if (!report.deleted_at) {
          const snapshot = jsonValue(report.snapshot)
          for (const processId of processIdsIn(snapshot).sort()) {
            if (report.kind === 'rental') await deleteProcessInTransaction(connection, processId, false, user)
            else await restoreRentalStatus(connection, processId, id, snapshot.previousReturnStates?.[processId])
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
