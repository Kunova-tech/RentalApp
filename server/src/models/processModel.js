import { machineJson } from './machineModel.js'

export function processJson(row) {
  const machine = machineJson(row)
  return {
    id: row.process_id,
    machineId: machine.id,
    machine,
    rentalDate: row.rental_date,
    endDate: row.end_date,
    createdAt: row.process_created_at instanceof Date ? row.process_created_at.toISOString() : row.process_created_at,
  }
}
