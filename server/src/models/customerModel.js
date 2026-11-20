import { CUSTOMER_FIELD_ORDER } from '../../../src/utils/customers.js'

export const CUSTOMER_COLUMNS = {
  name: 'name', phone: 'phone', location: 'location', company: 'company',
  companyNo: 'company_no', companyLocation: 'company_location', rep: 'rep', repPhone: 'rep_phone',
}

export function customerJson(row) {
  return {
    id: row.id,
    status: row.status ?? 'enable',
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : (row.created_at ?? null),
    ...Object.fromEntries(CUSTOMER_FIELD_ORDER.map((field) => [field, row[CUSTOMER_COLUMNS[field]] ?? ''])),
  }
}
