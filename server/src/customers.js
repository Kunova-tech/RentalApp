import { CUSTOMER_FIELD_ORDER, problemWith } from '../../src/utils/customers.js'

export const CUSTOMER_COLUMNS = {
  name: 'name', phone: 'phone', location: 'location', company: 'company',
  companyNo: 'company_no', companyLocation: 'company_location', rep: 'rep', repPhone: 'rep_phone',
}

export function customerJson(row) {
  return {
    id: `C-${1000 + row.id}`,
    ...Object.fromEntries(CUSTOMER_FIELD_ORDER.map((field) => [field, row[CUSTOMER_COLUMNS[field]] ?? ''])),
  }
}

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
  const id = /^C-\d+$/.test(value) ? Number(value.slice(2)) - 1000 : NaN
  if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) {
    throw Object.assign(new Error('Invalid customer ID.'), { status: 400 })
  }
  return id
}
