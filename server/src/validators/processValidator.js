import { processErrors } from '../../../src/utils/processes.js'
import { processPriceFromRate } from '../../../src/utils/agreementCharges.js'
import { machineId } from './machineValidator.js'

export function isProcessId(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function processId(value) {
  if (!isProcessId(value)) throw Object.assign(new Error('Invalid process UUID.'), { status: 400 })
  return value.toLowerCase()
}

export function validateProcess(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Please enter process details.'), { status: 400 })
  const price = processPriceFromRate(body) ?? body.price
  const fields = processErrors({ ...body, price })
  if (Object.keys(fields).length) throw Object.assign(new Error('Please check process details.'), { status: 400, fields })
  return { machineId: machineId(body.machineId), rentalDate: body.rentalDate, endDate: body.endDate || null,
    ...(body.processNumber !== undefined ? { processNumber: body.processNumber.trim() } : {}),
    ...(body.rentalTime !== undefined ? { rentalTime: body.rentalTime || null } : {}),
    ...(body.returnTime !== undefined ? { returnTime: body.returnTime || null } : {}),
    ...(price !== undefined ? { price: price === '' || price === null ? null : String(price) } : {}),
    ...(body.rate !== undefined ? { rate: body.rate === '' || body.rate === null ? null : String(body.rate) } : {}),
    ...(body.rateUnit !== undefined ? { rateUnit: body.rateUnit || null } : {}),
    ...(body.customerId !== undefined ? { customerId: body.customerId ? body.customerId.toLowerCase() : null } : {}),
  }
}
