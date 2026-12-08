import { machineJson } from './machineModel.js'
import { formatProcessNumber } from '../utils/processNumbers.js'

export function processJson(row) {
  const machine = machineJson(row)
  return {
    id: row.process_id,
    processNumber: row.process_label ?? formatProcessNumber(row.process_number),
    status: row.process_status ?? 'enable',
    machineId: machine.id,
    machine,
    price: row.price == null ? null : Number(row.price),
    rate: row.rate == null ? null : Number(row.rate),
    rateUnit: row.rate_unit ?? null,
    customerId: row.customer_id ?? null,
    customer: row.customer_id ? { id: row.customer_id, name: row.customer_name ?? '', company: row.customer_company ?? '' } : null,
    rentalDate: row.rental_date,
    endDate: row.end_date,
    returnedAt: row.returned_at instanceof Date ? row.returned_at.toISOString() : row.returned_at ?? null,
    rentalTime: row.rental_time?.slice(0, 5) ?? '',
    returnTime: row.return_time?.slice(0, 5) ?? '',
    createdAt: row.process_created_at instanceof Date ? row.process_created_at.toISOString() : row.process_created_at,
    updatedAt: row.process_updated_at instanceof Date ? row.process_updated_at.toISOString() : row.process_updated_at ?? null,
  }
}
