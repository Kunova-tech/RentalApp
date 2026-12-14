import { isProcessId } from '../validators/processValidator.js'
import { deleteProcessInTransaction } from './reportRepository.js'
import { rentalProcessPricing, updateRentalProcessPricing } from '../utils/agreementProcesses.js'
import { rentalAgreementDateError } from '../../../src/utils/rentalPeriod.js'

const jsonValue = (value) => typeof value === 'string' ? JSON.parse(value) : value
const timestamp = (value) => value instanceof Date ? value.toISOString() : value ?? null
const processIdsIn = (snapshot) => [...new Set((snapshot?.items ?? []).map((item) => item.process?.id)
  .filter(isProcessId).map((id) => id.toLowerCase()))]

export async function withSourceRentalNumbers(db, snapshot) {
  if (!snapshot || snapshot.sourceRentalNumbers?.length) return snapshot
  const ids = processIdsIn(snapshot)
  if (!snapshot.sourceRentalId && !ids.length) return snapshot
  const conditions = snapshot.sourceRentalId ? 'id = ?'
    : ids.map(() => "JSON_CONTAINS(snapshot, ?, '$.items')").join(' OR ')
  const params = snapshot.sourceRentalId ? [snapshot.sourceRentalId]
    : ids.map((id) => JSON.stringify([{ process: { id } }]))
  const [rows] = await db.execute(`SELECT number FROM agreement_reports WHERE kind = 'rental' AND (${conditions})`, params)
  const sourceRentalNumbers = [...new Set(rows.map(({ number }) => number).filter(Boolean))]
  return sourceRentalNumbers.length ? { ...snapshot, sourceRentalNumbers } : snapshot
}

export async function restoreRentalStatus(connection, id, agreementId, previousState, sourceRentalId = null) {
  if (previousState?.wasReturned) return
  const [rows] = await connection.execute('SELECT machine_id FROM processes WHERE id = ?', [id])
  if (!rows.length) return
  const machineId = rows[0].machine_id
  const [[machine]] = await connection.execute('SELECT id, availability_override, deleted_at FROM machines WHERE id = ? FOR UPDATE', [machineId])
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
  if (processes[0].status === 'enable' && (machine?.availability_override || machine?.deleted_at)) {
    throw Object.assign(new Error('Restore the machine to In Stock before undoing its return.'), {
      status: 409, fields: { machineUnavailable: true },
    })
  }
  const [[rental]] = await connection.execute(`SELECT snapshot FROM agreements
    WHERE kind = 'rental' AND (? IS NULL OR id = ?) AND JSON_CONTAINS(snapshot, ?, '$.items')
    LIMIT 1 FOR UPDATE`, [sourceRentalId, sourceRentalId, item])
  const snapshot = jsonValue(rental?.snapshot)
  const latestDates = snapshot?.values && !rentalAgreementDateError(snapshot.values)
  const index = snapshot?.items?.findIndex((line) => line.process?.id === id) ?? -1
  const latestPricing = index >= 0 && snapshot.values ? rentalProcessPricing(snapshot)[index] : undefined
  const endDate = latestDates ? snapshot.values.hireTo || null : previousState?.endDate
  const customerId = snapshot?.customerId ?? previousState?.customerId
  await connection.execute(`UPDATE processes SET returned_at = NULL, rental_date = COALESCE(?, rental_date),
    ${endDate !== undefined ? 'end_date = ?,' : ''} ${customerId !== undefined ? 'customer_id = ?,' : ''}
    updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [
    latestDates ? snapshot.values.hireFrom : previousState?.rentalDate ?? null,
    ...(endDate !== undefined ? [endDate] : []),
    ...(customerId !== undefined ? [customerId] : []), id,
  ])
  if (latestPricing) await updateRentalProcessPricing(connection, id, latestPricing)
  else if (previousState?.rentalDate) {
    await updateRentalProcessPricing(connection, id, {
      price: previousState.price ?? null, rate: previousState.rate ?? null, rateUnit: previousState.rateUnit ?? null,
    })
  }
}

export function agreementReportJson(row, fallbackRentalNumbers) {
  const snapshot = jsonValue(row.snapshot) || {}
  const values = snapshot.values || {}
  const total = snapshot.totals?.total
  return {
    id: row.id, kind: row.kind, number: row.number,
    ...(row.kind === 'return' ? {
      sourceRentalNumbers: snapshot.sourceRentalNumbers?.length ? snapshot.sourceRentalNumbers : fallbackRentalNumbers ?? [],
    } : {}),
    processIds: jsonValue(row.process_ids) ?? [...new Set((snapshot.items || []).map((item) => item.process?.processNumber).filter(Boolean))],
    customer: values.customer || '',
    units: [...new Set((snapshot.items || []).map((item) => item.unit).filter(Boolean))],
    hireFrom: values.hireFrom || '', hireTo: values.hireTo || '',
    total: total == null || total === '' || !Number.isFinite(Number(total)) ? null : Number(total),
    createdAt: timestamp(row.created_at), createdBy: jsonValue(row.created_by) ?? null,
    updatedAt: timestamp(row.updated_at), updatedBy: jsonValue(row.updated_by) ?? null,
    deletedAt: timestamp(row.deleted_at), deletedBy: jsonValue(row.deleted_by) ?? null,
  }
}
export function createAgreementReportRepository(db) {
  return {
    async getArchived(id) {
      const [[row]] = await db.execute('SELECT id, kind, number, snapshot, deleted_at FROM agreement_reports WHERE id = ? AND deleted_at IS NOT NULL', [id])
      if (!row) return null
      const snapshot = { ...jsonValue(row.snapshot) }
      delete snapshot.equipmentEditHash
      return { id: row.id, kind: row.kind, number: row.number,
        snapshot: row.kind === 'return' ? await withSourceRentalNumbers(db, snapshot) : snapshot,
        deletedAt: timestamp(row.deleted_at) }
    },
    async list() {
      const [rows] = await db.execute('SELECT * FROM agreement_reports ORDER BY created_at DESC, id DESC')
      const rentalNumbersById = new Map()
      const rentalNumbersByProcess = new Map()
      for (const row of rows) {
        if (row.kind !== 'rental') continue
        rentalNumbersById.set(row.id, row.number)
        for (const id of processIdsIn(jsonValue(row.snapshot))) rentalNumbersByProcess.set(id, row.number)
      }
      const returns = new Map(rows.filter((row) => row.kind === 'return' && !row.deleted_at).map((row) => {
        const snapshot = jsonValue(row.snapshot)
        return [row.id, processIdsIn(snapshot).filter((id) => !snapshot.previousReturnStates?.[id]?.wasReturned)]
      }))
      const ids = [...new Set([...returns.values()].flat())]
      const [[conflicts], [savedReturns]] = await Promise.all([
        ids.length ? db.execute(`SELECT p.id, (m.availability_override IS NOT NULL OR m.deleted_at IS NOT NULL) AS unavailable FROM processes p
          JOIN machines m ON m.id = p.machine_id
          WHERE p.id IN (${ids.map(() => '?').join(', ')}) AND p.status = 'enable' AND p.returned_at IS NOT NULL
          AND (m.availability_override IS NOT NULL OR m.deleted_at IS NOT NULL OR EXISTS
            (SELECT 1 FROM processes active WHERE active.machine_id = p.machine_id
              AND active.status = 'enable' AND active.returned_at IS NULL))`, ids) : [[]],
        db.execute('SELECT id, snapshot FROM return_agreements'),
      ])
      const conflictingIds = new Set(conflicts.map(({ id }) => id))
      const unavailableIds = new Set(conflicts.filter(({ unavailable }) => unavailable).map(({ id }) => id))
      const owners = new Map()
      const sourceRentals = new Set()
      for (const row of savedReturns) {
        const snapshot = jsonValue(row.snapshot)
        if (snapshot?.sourceRentalId) sourceRentals.add(snapshot.sourceRentalId)
        for (const id of processIdsIn(snapshot)) {
          const agreements = owners.get(id) ?? []
          agreements.push(row.id)
          owners.set(id, agreements)
        }
      }
      return rows.map((row) => {
        const hasReturnAgreement = row.kind === 'rental' && !row.deleted_at && (sourceRentals.has(row.id) ||
          processIdsIn(jsonValue(row.snapshot)).some((id) => owners.has(id)))
        const hasActiveRental = returns.get(row.id)?.some((id) => conflictingIds.has(id) &&
          !owners.get(id)?.some((owner) => owner !== row.id))
        const hasUnavailableMachine = returns.get(row.id)?.some((id) => unavailableIds.has(id) &&
          !owners.get(id)?.some((owner) => owner !== row.id))
        const snapshot = row.kind === 'return' ? jsonValue(row.snapshot) : null
        const sourceNumber = rentalNumbersById.get(snapshot?.sourceRentalId)
        const fallback = sourceNumber ? [sourceNumber]
          : [...new Set(processIdsIn(snapshot).map((id) => rentalNumbersByProcess.get(id)).filter(Boolean))]
        return { ...agreementReportJson(row, fallback), ...(hasReturnAgreement || hasActiveRental ? { deleteBlocked: true } : {}),
          ...(hasUnavailableMachine ? { machineUnavailable: true } : {}) }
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
          const processIds = processIdsIn(snapshot).sort()
          if (report.kind === 'rental') {
            if (processIds.length) {
              await connection.execute(`SELECT id FROM processes WHERE id IN (${processIds.map(() => '?').join(', ')}) ORDER BY id FOR UPDATE`, processIds)
            }
            const linkedItems = processIds.map((processId) => JSON.stringify([{ process: { id: processId } }]))
            const conditions = ["JSON_UNQUOTE(JSON_EXTRACT(snapshot, '$.sourceRentalId')) = ?",
              ...linkedItems.map(() => "JSON_CONTAINS(snapshot, ?, '$.items')")]
            const [returns] = await connection.execute(`SELECT id FROM return_agreements WHERE ${conditions.join(' OR ')} LIMIT 1 FOR UPDATE`, [id, ...linkedItems])
            if (returns.length) throw Object.assign(new Error('This Rental Agreement has a saved Return Agreement. Delete the Return Agreement first.'), {
              status: 409, fields: { linkedReturnAgreement: true },
            })
          }
          for (const processId of processIds) {
            if (report.kind === 'rental') await deleteProcessInTransaction(connection, processId, false, user)
            else await restoreRentalStatus(connection, processId, id, snapshot.previousReturnStates?.[processId], snapshot.sourceRentalId)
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
