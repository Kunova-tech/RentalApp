import { MACHINE_FIELDS, MACHINE_MONEY, machinePayload, machineProblem, machineValues } from '../../../src/utils/machines.js'

export function machineId(value) {
  const id = /^[1-9]\d*$/.test(String(value)) ? Number(value) : NaN
  if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw Object.assign(new Error('Invalid machine ID.'), { status: 400 })
  return id
}

export function validateMachine(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Machine details must be an object.'), { status: 400 })
  for (const field of MACHINE_FIELDS) {
    const value = body[field]
    const valid = MACHINE_MONEY.includes(field)
      ? value == null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
      : value === undefined || typeof value === 'string' || (field === 'purchaseDate' && value === null)
    if (!valid) throw Object.assign(new Error(`${field} has an invalid type.`), { status: 400 })
  }
  if (typeof body.condition !== 'string') throw Object.assign(new Error('Condition is required.'), { status: 400, fields: { condition: { key: 'machineError.condition' } } })
  const values = machineValues(body)
  const fields = Object.fromEntries(MACHINE_FIELDS.map((field) => [field, machineProblem(field, values[field])]).filter(([, error]) => error))
  if (Object.keys(fields).length) throw Object.assign(new Error('Please check machine details.'), { status: 400, fields })
  const payload = machinePayload(values)
  return MACHINE_FIELDS.map((field) => field === 'purchaseDate'
    ? (body.purchaseDate === undefined ? undefined : payload.purchaseDate || null)
    : payload[field])
}


export function validateMachineCondition(body) {
  if (!['new', 'used'].includes(body?.condition)) {
    throw Object.assign(new Error('Invalid machine condition.'), { status: 400, fields: { condition: { key: 'machineError.condition' } } })
  }
  return body.condition
}
