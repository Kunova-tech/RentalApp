import { CUSTOMER_FIELD_ORDER, problemWith } from '../../../src/utils/customers.js'

export function validateCustomer(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Customer details must be an object.'), { status: 400 })
  }
  const values = {}
  for (const field of CUSTOMER_FIELD_ORDER) {
    if (body[field] !== undefined && typeof body[field] !== 'string') {
      throw Object.assign(new Error(`${field} must be text.`), { status: 400 })
    }
    values[field] = (body[field] ?? '').trim()
  }
  const fields = Object.fromEntries(CUSTOMER_FIELD_ORDER
    .map((field) => [field, problemWith(field, values, { onSave: true })])
    .filter(([, error]) => error))
  if (Object.keys(fields).length) {
    throw Object.assign(new Error('Please check the customer details.'), { status: 400, fields })
  }
  return CUSTOMER_FIELD_ORDER.map((field) => values[field])
}

export function customerId(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw Object.assign(new Error('Invalid customer ID.'), { status: 400 })
  }
  return value.toLowerCase()
}
