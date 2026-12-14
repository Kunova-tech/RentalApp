import { agreementCharges } from '../../../src/utils/agreementCharges.js'
import { PROCESS_RATE_UNITS, processErrors } from '../../../src/utils/processes.js'
import { rentalAgreementDateError } from '../../../src/utils/rentalPeriod.js'
import { PROCESS_SELECT, processJson } from '../models/processModel.js'
import { isProcessId } from '../validators/processValidator.js'
import { deleteProcessInTransaction } from '../repositories/reportRepository.js'

const linkedIds = (snapshot) => snapshot.items
  .map((item) => item.process?.id).filter(isProcessId).map((id) => id.toLowerCase()).sort()

export async function cancelRemovedRentalProcesses(connection, agreementId, previous, current, user) {
  const retained = new Set(linkedIds(current))
  for (const id of new Set(linkedIds(previous))) {
    if (retained.has(id)) continue
    const link = JSON.stringify([{ process: { id } }])
    const [[process]] = await connection.execute(`SELECT p.returned_at,
      EXISTS (SELECT 1 FROM return_agreements WHERE JSON_CONTAINS(snapshot, ?, '$.items')) AS has_return,
      EXISTS (SELECT 1 FROM agreements WHERE id <> ? AND JSON_CONTAINS(snapshot, ?, '$.items')) AS shared_rental
      FROM processes p WHERE p.id = ? FOR UPDATE`, [link, agreementId, link, id])
    if (!process) continue
    if (process.returned_at || process.has_return || process.shared_rental) {
      throw Object.assign(new Error('This equipment already has a return or belongs to another rental.'), {
        status: 409, fields: { equipmentRemoval: true },
      })
    }
    await deleteProcessInTransaction(connection, id, false, user)
  }
}

export async function checkRentalProcessLinks(connection, snapshot, savedSnapshot, editRentalEquipment) {
  const ids = linkedIds(snapshot)
  const savedIds = savedSnapshot ? linkedIds(savedSnapshot) : []
  if (savedSnapshot && !editRentalEquipment) {
    if (ids.length === savedIds.length && ids.every((id, index) => id === savedIds[index])) return
    throw Object.assign(new Error('Equipment links cannot be changed on a saved Rental Agreement.'), { status: 409 })
  }
  const unavailable = () => Object.assign(new Error('One or more Processes are no longer available for this Rental Agreement.'), {
    status: 409, fields: { rentalEquipment: true },
  })
  if (new Set(ids).size !== ids.length) throw unavailable()
  for (const id of ids) {
    if (savedIds.includes(id)) continue
    const item = JSON.stringify([{ process: { id } }])
    const [rows] = await connection.execute(`SELECT
      EXISTS (SELECT 1 FROM agreements a WHERE JSON_CONTAINS(a.snapshot, ?, '$.items')) AS has_rental
      FROM processes p WHERE p.id = ? AND p.returned_at IS NULL FOR UPDATE`, [item, id])
    const row = rows[0]
    if (!row || row.has_rental) throw unavailable()
  }
}

// Keep the user-facing IDs in report history even after a process is deleted.
export async function agreementProcessIds(db, snapshot) {
  const processes = [...new Map((snapshot.items || [])
    .filter((item) => item.process?.id)
    .map((item) => [item.process.id, item.process])).values()]
  if (!processes.length) return []
  const missing = processes.filter((process) => !process.processNumber)
  const labels = new Map()
  if (missing.length) {
    const [rows] = await db.execute(`SELECT id, process_label FROM process_reports WHERE id IN (${missing.map(() => '?').join(', ')})`,
      missing.map((process) => process.id))
    for (const row of rows) labels.set(row.id, row.process_label)
  }
  return [...new Set(processes.map((process) => process.processNumber || labels.get(process.id)).filter(Boolean))]
}
export function rentalProcessPricing(snapshot, kind = 'rental') {
  const { amounts } = agreementCharges(snapshot.items, snapshot.values, snapshot.version >= 2, kind)
  return snapshot.items.map((item, index) => {
    if (item.rate === undefined) return undefined
    if (item.rate == null || String(item.rate).trim() === '') return { price: null, rate: null, rateUnit: null }
    const price = amounts[index].toFixed(2)
    const rate = Number(String(item.rate).replace(/[,\s]/g, '')).toFixed(2)
    const error = processErrors({ price }).price || processErrors({ price: rate }).price
    if (error) throw Object.assign(new Error('An equipment amount is outside the supported price range.'), { status: 400, fields: { price: error } })
    const rateUnit = PROCESS_RATE_UNITS.includes(item.per) ? item.per : null
    return { price, rate, rateUnit }
  })
}

export async function findAgreementCustomer(connection, customer) {
  if (!customer) return undefined
  const [matches] = await connection.execute(`SELECT id FROM customers
    WHERE COALESCE(NULLIF(company, ''), name) = ? AND status = 'enable' AND deleted_at IS NULL LIMIT 2`, [customer])
  return matches.length === 1 ? matches[0].id : undefined
}

export async function updateRentalProcessPricing(connection, id, { price, rate, rateUnit }) {
  await connection.execute('UPDATE processes SET price = ?, rate = ?, rate_unit = ? WHERE id = ?', [price, rate, rateUnit, id])
  return { price: price === null ? null : Number(price), rate: rate === null ? null : Number(rate), rateUnit }
}

export async function syncRentalProcesses(connection, snapshot, prepared, savedSnapshot, editRentalEquipment) {
  if (!snapshot.items?.some((item) => isProcessId(item.process?.id))) return snapshot
  const pricing = prepared && !editRentalEquipment ? [] : rentalProcessPricing(snapshot)
  const rentalDate = snapshot.values.hireFrom
  const endDate = snapshot.values.hireTo || null
  const syncDates = !rentalAgreementDateError(snapshot.values)
  if (!syncDates && !pricing.some(Boolean)) return snapshot
  let customerId = prepared ? snapshot.customerId : savedSnapshot?.customerId
  const customer = snapshot.values.customer?.trim?.()
  if (!prepared && customer && (!customerId || customer !== savedSnapshot?.values.customer)) {
    customerId = await findAgreementCustomer(connection, customer) ?? customerId
  }
  const items = [...snapshot.items]
  const machines = new Map((snapshot.machines ?? []).map((machine) => [String(machine.id), machine]))
  const linked = items.map((item, index) => ({ item, index }))
    .filter(({ item }) => isProcessId(item.process?.id))
    .sort((a, b) => a.item.process.id.localeCompare(b.item.process.id))
  for (const { item, index } of linked) {
    const id = item.process.id
    const link = JSON.stringify([{ process: { id } }])
    const [[current]] = await connection.execute(`SELECT EXISTS (
      SELECT 1 FROM return_agreements WHERE JSON_CONTAINS(snapshot, ?, '$.items')
    ) AS has_return_agreement FROM processes WHERE id = ? FOR UPDATE`, [link, id])
    if (!current) continue
    if (syncDates && !current.has_return_agreement) {
      await connection.execute(
        'UPDATE processes SET rental_date = ?, end_date = CASE WHEN returned_at IS NULL THEN ? ELSE end_date END, customer_id = COALESCE(?, customer_id) WHERE id = ?',
        [rentalDate, endDate, customerId ?? null, id],
      )
    }
    if (pricing[index] && !current.has_return_agreement) await updateRentalProcessPricing(connection, id, pricing[index])
    const [rows] = await connection.execute(`${PROCESS_SELECT} WHERE p.id = ? FOR UPDATE`, [id])
    if (!rows[0]) continue
    const process = processJson(rows[0])
    machines.set(process.machineId, process.machine)
    items[index] = { ...item, machineId: process.machineId, unit: process.machine.unitNo, process }
  }
  return { ...snapshot, ...(customerId ? { customerId } : {}), items, machines: [...machines.values()] }
}
