import { agreementCharges } from '../../../src/utils/agreementCharges.js'
import { processErrors } from '../../../src/utils/processes.js'
import { isProcessId } from '../validators/processValidator.js'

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
export function rentalProcessPrices(snapshot) {
  const { amounts } = agreementCharges(snapshot.items, snapshot.values, snapshot.version >= 2)
  return snapshot.items.map((item, index) => {
    if (item.rate === undefined) return undefined
    if (item.rate == null || String(item.rate).trim() === '') return null
    const price = amounts[index].toFixed(2)
    const error = processErrors({ price }).price
    if (error) throw Object.assign(new Error('An equipment amount is outside the supported price range.'), { status: 400, fields: { price: error } })
    return price
  })
}

export async function syncRentalProcessPrices(connection, snapshot) {
  if (!snapshot.items?.some((item) => isProcessId(item.process?.id) && item.rate !== undefined)) return snapshot
  const prices = rentalProcessPrices(snapshot)
  const items = [...snapshot.items]
  const linked = items.map((item, index) => ({ item, index }))
    .filter(({ item, index }) => isProcessId(item.process?.id) && prices[index] !== undefined)
    .sort((a, b) => a.item.process.id.localeCompare(b.item.process.id))
  for (const { item, index } of linked) {
    const price = prices[index]
    await connection.execute('UPDATE processes SET price = ? WHERE id = ?', [price, item.process.id])
    items[index] = { ...item, process: { ...item.process, price: price === null ? null : Number(price) } }
  }
  return { ...snapshot, items }
}
