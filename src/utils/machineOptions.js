import { MACHINE_TYPE_LABELS } from '../constants/machineTypes.js'

export const machineTypeLabel = (type) => Object.hasOwn(MACHINE_TYPE_LABELS, type) ? MACHINE_TYPE_LABELS[type] : type

export function machineOptionNames(kind, options, machines = [], current = '', legacyTypes = []) {
  const values = [
    ...options.filter((row) => row.kind === kind).map((row) => row.name),
    ...machines.map((row) => row[kind]),
    ...(kind === 'type' ? legacyTypes.map((row) => row.en) : []),
    current,
  ]
  const seen = new Set()
  return values.filter((name) => {
    if (typeof name !== 'string' || !name.trim()) return false
    const key = name.trim().toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).sort((a, b) => a.localeCompare(b))
}
