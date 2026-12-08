import { formatDate, validDateOnly } from './dates.js'

export const MACHINE_FIELDS = ['supplier', 'condition', 'cost', 'type', 'brand', 'model', 'frpValue', 'tesNo', 'unitNo', 'engineNo', 'serialNo', 'purchaseDate']
export const MACHINE_REQUIRED = {
  condition: 'machineError.condition',
  supplier: 'machineError.supplier', cost: 'machineError.cost', type: 'machineError.type',
  brand: 'machineError.brand', model: 'machineError.model', tesNo: 'machineError.tesNo', unitNo: 'machineError.unitNo',
}
export const MACHINE_LIMITS = { supplier: 255, condition: 4, type: 40, brand: 120, model: 120, tesNo: 80, unitNo: 120, engineNo: 120, serialNo: 120 }
export const MACHINE_MONEY = ['cost', 'frpValue']
export const moneyNumber = (value) => Number(String(value).replace(/[,\s]/g, ''))
export const machineMoney = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function formatMachinePurchaseDate(value, today, lang) {
  if (!validDateOnly(value)) return ''
  const date = formatDate(value)
  if (value > today) return date

  // Count calendar months so January to December shows eleven months.
  const [purchaseYear, purchaseMonth] = value.split('-').map(Number)
  const [currentYear, currentMonth] = today.split('-').map(Number)
  const totalMonths = (currentYear - purchaseYear) * 12 + currentMonth - purchaseMonth
  const years = Math.floor(totalMonths / 12)
  const months = totalMonths % 12
  const chinese = lang === 'zh'
  const formatUnit = (amount, unit) => new Intl.NumberFormat(chinese ? 'zh-MY' : 'en-MY', {
    style: 'unit', unit, unitDisplay: 'long',
  }).format(amount)
  const parts = []
  if (years) parts.push(formatUnit(years, 'year'))
  if (months || !years) parts.push(formatUnit(months, 'month'))
  return chinese ? `${date}（${parts.join('')}）` : `${date} (${parts.join(' ')})`
}

export const MACHINE_NUMBER_PREFIX = ''
export const MACHINE_PREFIX_LIMIT = 16

export function normalizeMachinePrefix(value) {
  if (typeof value !== 'string') return null
  const prefix = value.trim().toUpperCase()
  return prefix.length <= MACHINE_PREFIX_LIMIT && /^(?:[A-Z][A-Z-]*)?$/.test(prefix) ? prefix : null
}

export function nextMachineNumber(numbers, prefix = MACHINE_NUMBER_PREFIX) {
  let highest = 0n
  for (const number of numbers) {
    const text = String(number ?? '').toUpperCase()
    const numeric = prefix === 'HW' && text.startsWith('TES')
      ? text.slice(3) : text.startsWith(prefix) ? text.slice(prefix.length) : ''
    if (!/^\d+$/.test(numeric)) continue
    const suffix = BigInt(numeric)
    if (suffix > highest) highest = suffix
  }
  return `${prefix}${String(highest + 1n).padStart(4, '0')}`
}

export function machineProblem(name, value, machines = [], excludeId) {
  const v = String(value ?? '').trim()
  if (!v) return MACHINE_REQUIRED[name] ? { key: MACHINE_REQUIRED[name] } : null
  if (name === 'purchaseDate' && !validDateOnly(v)) return { key: 'machineError.purchaseDate' }
  if (MACHINE_MONEY.includes(name)) {
    if (!/^\d+(\.\d{1,2})?$/.test(v.replace(/[,\s]/g, '')) || moneyNumber(v) > 9999999999.99) {
      return { key: 'machineError.money' }
    }
  }
  if (name === 'condition' && !['new', 'used'].includes(v)) return { key: 'machineError.condition' }
  if (v.length > (MACHINE_LIMITS[name] ?? Infinity)) return { key: 'machineError.tooLong' }
  if (name === 'tesNo' || name === 'unitNo') {
    const taken = machines.find((m) => m.id !== excludeId && m[name].trim().toLowerCase() === v.toLowerCase())
    if (taken) return { key: `machineError.${name}Taken`, vars: { unit: taken.unitNo, tes: taken.tesNo } }
  }
  return null
}

export function machineValues(machine) {
  return Object.fromEntries(MACHINE_FIELDS.map((field) => [field, String(machine?.[field] ?? (field === 'condition' ? 'new' : ''))]))
}

export function machinePayload(values) {
  return Object.fromEntries(MACHINE_FIELDS.map((field) => [field, MACHINE_MONEY.includes(field)
    ? (String(values[field]).trim() ? moneyNumber(values[field]) : null)
    : values[field].trim()]))
}

export function machineChanged(values, original) {
  return MACHINE_FIELDS.some((field) => {
    const normalize = (value) => MACHINE_MONEY.includes(field)
      ? (String(value).trim() ? moneyNumber(value) : null) : String(value).trim()
    return normalize(values[field]) !== normalize(original[field])
  })
}
