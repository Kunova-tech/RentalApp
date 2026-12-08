import { agreementCharges } from '../../../src/utils/agreementCharges.js'
import { PROCESS_RATE_UNITS, processErrors } from '../../../src/utils/processes.js'
import { rentalAgreementDateError } from '../../../src/utils/rentalPeriod.js'
import { isProcessId } from '../validators/processValidator.js'

const linkedIds = (snapshot) => snapshot.items
  .map((item) => item.process?.id).filter(isProcessId).map((id) => id.toLowerCase()).sort()

export async function checkRentalProcessLinks(connection, snapshot, savedSnapshot) {
  const ids = linkedIds(snapshot)
  if (savedSnapshot) {
    const savedIds = linkedIds(savedSnapshot)
    if (ids.length === savedIds.length && ids.every((id, index) => id === savedIds[index])) return
    throw Object.assign(new Error('Equipment links cannot be changed on a saved Rental Agreement.'), { status: 409 })
  }
  const unavailable = () => Object.assign(new Error('One or more Processes are no longer available for this Rental Agreement.'), {
    status: 409, fields: { rentalEquipment: true },
  })
  if (new Set(ids).size !== ids.length) throw unavailable()
  let companyId
  for (const id of ids) {
    const item = JSON.stringify([{ process: { id } }])
    const [rows] = await connection.execute(`SELECT p.customer_id,
      EXISTS (SELECT 1 FROM agreements a WHERE JSON_CONTAINS(a.snapshot, ?, '$.items')) AS has_rental
      FROM processes p WHERE p.id = ? AND p.returned_at IS NULL FOR UPDATE`, [item, id])
    const row = rows[0]
    if (!row || row.has_rental || (ids.length > 1 && (!row.customer_id || (companyId && companyId !== row.customer_id)))) throw unavailable()
    companyId = row.customer_id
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
export function rentalProcessPricing(snapshot) {
  const { amounts } = agreementCharges(snapshot.items, snapshot.values, snapshot.version >= 2)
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

export async function updateRentalProcessPricing(connection, id, { price, rate, rateUnit }) {
  await connection.execute('UPDATE processes SET price = ?, rate = ?, rate_unit = ? WHERE id = ?', [price, rate, rateUnit, id])
  return { price: price === null ? null : Number(price), rate: rate === null ? null : Number(rate), rateUnit }
}

export async function syncRentalProcesses(connection, snapshot, pricingAlreadySaved) {
  if (!snapshot.items?.some((item) => isProcessId(item.process?.id))) return snapshot
  const pricing = pricingAlreadySaved ? [] : rentalProcessPricing(snapshot)
  const rentalDate = snapshot.values.hireFrom
  const endDate = snapshot.values.hireTo || null
  const syncDates = !rentalAgreementDateError(snapshot.values)
  const items = [...snapshot.items]
  const linked = items.map((item, index) => ({ item, index }))
    .filter(({ item }) => isProcessId(item.process?.id))
    .sort((a, b) => a.item.process.id.localeCompare(b.item.process.id))
  for (const { item, index } of linked) {
    const id = item.process.id
    const fields = pricing[index] ? await updateRentalProcessPricing(connection, id, pricing[index]) : {}
    if (syncDates) {
      const [result] = await connection.execute(
        'UPDATE processes SET rental_date = ?, end_date = ? WHERE id = ? AND returned_at IS NULL',
        [rentalDate, endDate, id],
      )
      if (result.affectedRows) Object.assign(fields, { rentalDate, endDate })
    }
    items[index] = { ...item, process: { ...item.process, ...fields } }
  }
  return { ...snapshot, items }
}
