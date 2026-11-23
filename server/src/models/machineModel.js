import { MACHINE_FIELDS, MACHINE_MONEY } from '../../../src/utils/machines.js'

export const MACHINE_COLUMNS = {
  supplier: 'supplier', condition: 'machine_condition', cost: 'cost', type: 'machine_type', brand: 'brand',
  model: 'model', frpValue: 'frp_value', tesNo: 'tes_no', unitNo: 'unit_no', engineNo: 'engine_no', serialNo: 'serial_no',
  pricePerMonth: 'price_per_month',
}

export function machineJson(row) {
  return {
    id: `M-${1000 + row.id}`,
    status: row.status ?? 'enable',
    availability: row.is_broken ? 'broken' : (row.availability ?? 'in_stock'),
    ...Object.fromEntries(MACHINE_FIELDS.map((field) => [field, MACHINE_MONEY.includes(field)
      ? (row[MACHINE_COLUMNS[field]] == null ? null : Number(row[MACHINE_COLUMNS[field]]))
      : row[MACHINE_COLUMNS[field]] ?? ''])),
  }
}
