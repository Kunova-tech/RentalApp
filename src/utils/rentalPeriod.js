import { validRentalDate } from './processes.js'

// Inclusive rental months: 20 November + one month ends on 19 December.
// If that day is missing in the target month, use its last day.
export function rentalMonthEnd(start, months) {
  if (!validRentalDate(start) || !Number.isInteger(months) || months < 1 || months > 12) return ''
  const [year, month, day] = start.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate()
  const end = new Date(Date.UTC(year, month - 1 + months, Math.min(day - 1, lastDay)))
  return end.getUTCFullYear() <= 9999 ? end.toISOString().slice(0, 10) : ''
}

export function rentalMonths(start, end) {
  if (!end) return ''
  return Array.from({ length: 12 }, (_, index) => index + 1)
    .find((months) => rentalMonthEnd(start, months) === end) ?? ''
}
