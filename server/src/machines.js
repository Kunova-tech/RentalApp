import { MACHINE_FIELDS, MACHINE_MONEY, machinePayload, machineProblem, machineValues } from '../../src/utils/machines.js'

export const MACHINE_COLUMNS = {
  supplier: 'supplier', condition: 'machine_condition', cost: 'cost', type: 'machine_type', brand: 'brand',
  model: 'model', frpValue: 'frp_value', tesNo: 'tes_no', unitNo: 'unit_no', engineNo: 'engine_no', serialNo: 'serial_no',
}

export function machineJson(row) {
  return {
    id: `M-${1000 + row.id}`,
    ...Object.fromEntries(MACHINE_FIELDS.map((field) => [field, MACHINE_MONEY.includes(field)
      ? (row[MACHINE_COLUMNS[field]] == null ? null : Number(row[MACHINE_COLUMNS[field]]))
      : row[MACHINE_COLUMNS[field]] ?? ''])),
  }
}

export function machineId(value) {
  const id = /^M-\d+$/.test(value) ? Number(value.slice(2)) - 1000 : NaN
  if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw Object.assign(new Error('Invalid machine ID.'), { status: 400 })
  return id
}

export function validateMachine(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Machine details must be an object.'), { status: 400 })
  for (const field of MACHINE_FIELDS) {
    const value = body[field]
    const valid = MACHINE_MONEY.includes(field)
      ? value == null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
      : value === undefined || typeof value === 'string'
    if (!valid) throw Object.assign(new Error(`${field} has an invalid type.`), { status: 400 })
  }
  if (typeof body.condition !== 'string') throw Object.assign(new Error('Condition is required.'), { status: 400, fields: { condition: { key: 'machineError.condition' } } })
  const values = machineValues(body)
  const fields = Object.fromEntries(MACHINE_FIELDS.map((field) => [field, machineProblem(field, values[field])]).filter(([, error]) => error))
  if (Object.keys(fields).length) throw Object.assign(new Error('Please check machine details.'), { status: 400, fields })
  const payload = machinePayload(values)
  return MACHINE_FIELDS.map((field) => payload[field])
}

// The UNIQUE indexes enforce identifier ownership even for concurrent requests and deleted machines.
export function machineConflict(error) {
  if (error.code !== 'ER_DUP_ENTRY') return null
  const field = String(error.sqlMessage || error.message).includes('machines_tes_no') ? 'tesNo' : 'unitNo'
  return { error: 'Machine identifier is already in use.', fields: { [field]: { key: `machineError.${field}Conflict` } } }
}
