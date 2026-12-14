import { MACHINE_FIELDS, MACHINE_MONEY } from '../../../src/utils/machines.js'

export const MACHINE_COLUMNS = {
  supplier: 'supplier', condition: 'machine_condition', cost: 'cost', type: 'machine_type', brand: 'brand',
  model: 'model', frpValue: 'frp_value', tesNo: 'tes_no', unitNo: 'unit_no', engineNo: 'engine_no', serialNo: 'serial_no',
  purchaseDate: 'purchase_date',
}

export function machineJson(row) {
  return {
    id: String(row.id),
    availability: row.availability_override ?? row.availability ?? 'in_stock',
    ...(row.has_active_rental ? { hasActiveRental: true } : {}),
    ...Object.fromEntries(MACHINE_FIELDS.map((field) => [field, MACHINE_MONEY.includes(field)
      ? (row[MACHINE_COLUMNS[field]] == null ? null : Number(row[MACHINE_COLUMNS[field]]))
      : row[MACHINE_COLUMNS[field]] ?? ''])),
    ...(row.purchase_date instanceof Date ? { purchaseDate: row.purchase_date.toISOString().slice(0, 10) } : {}),
    ...(row.tes_no_prefix == null ? {} : { tesNoPrefix: row.tes_no_prefix }),
    ...(row.rental_revenue == null ? {} : { rentalRevenue: Number(row.rental_revenue) }),
  }
}
