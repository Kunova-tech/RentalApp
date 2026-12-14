import { validRentalDate } from './processes.js'

const DAY_MS = 86400000

export function rentalAgreementDateError({ hireFrom, hireTo }, requireHireTo = false, latestHireTo) {
  if (!validRentalDate(hireFrom)) return 'process.error.rentalDate'
  if (hireTo == null || hireTo === '') return requireHireTo ? 'agreement.returnHireToRequired' : ''
  if (!validRentalDate(hireTo)) return 'process.error.endDate'
  if (hireTo < hireFrom) return 'process.error.dateOrder'
  return latestHireTo && hireTo > latestHireTo ? 'agreement.returnHireToFuture' : ''
}

export function formatRentalDays(start, end) {
  if (!validRentalDate(start) || !validRentalDate(end) || end < start) return ''
  const days = (Date.parse(end) - Date.parse(start)) / DAY_MS + 1
  return days === 1 ? '1 day' : `${days} days`
}

function monthlyEnd(start, months) {
  const year = start.getUTCFullYear()
  const month = start.getUTCMonth() + months
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(start.getUTCDate() - 1, lastDay)))
}

// Inclusive rental months: 20 November + one month ends on 19 December.
// If that day is missing in the target month, use its last day.
export function rentalMonthEnd(start, months) {
  if (!validRentalDate(start) || !Number.isInteger(months) || months < 1 || months > 12) return ''
  const end = monthlyEnd(new Date(start), months)
  return end.getUTCFullYear() <= 9999 ? end.toISOString().slice(0, 10) : ''
}

export function rentalPeriodUnits(period, start, end) {
  if (!validRentalDate(start) || !validRentalDate(end) || end < start) return 1
  const first = new Date(start)
  const last = new Date(end)
  const days = (last - first) / DAY_MS + 1
  if (period === 'day') return days
  if (period === 'week') return days / 7
  if (period !== 'month') return 1

  // Count whole months from the hire start before prorating any remaining days.
  let months = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth() + 1
  while (months > 0 && monthlyEnd(first, months) > last) months--
  let remaining = months ? new Date(monthlyEnd(first, months).getTime() + DAY_MS) : first
  let units = months
  while (remaining <= last) {
    const monthEnd = new Date(Date.UTC(remaining.getUTCFullYear(), remaining.getUTCMonth() + 1, 0))
    units += ((Math.min(monthEnd, last) - remaining) / DAY_MS + 1) / monthEnd.getUTCDate()
    remaining = new Date(monthEnd.getTime() + DAY_MS)
  }
  return units
}

export function rentalMonths(start, end) {
  if (!end) return ''
  return Array.from({ length: 12 }, (_, index) => index + 1)
    .find((months) => rentalMonthEnd(start, months) === end) ?? ''
}

export function rentalPeriodCalendar({ rentalDate, endDate, onChange, t }) {
  const months = rentalMonths(rentalDate, endDate)
  const minDate = '1000-01-01'
  const maxDate = '9999-12-31'
  return {
    start: {
      min: minDate, max: maxDate,
      period: { endDate, onChange: ({ rentalDate, endDate: selectedEnd }) =>
        onChange({ rentalDate, endDate: selectedEnd === rentalDate ? '' : selectedEnd }), shortcuts: {
        label: t('rentalPeriod.duration'),
        options: [{ value: '', label: t('rentalPeriod.manual') },
          ...Array.from({ length: 12 }, (_, index) => ({ value: index + 1,
            label: t(index === 0 ? 'rentalPeriod.oneMonth' : 'rentalPeriod.months', { count: index + 1 }) }))],
        isDisabled: (start, count) => !validRentalDate(start) || Boolean(count && !rentalMonthEnd(start, count)),
        onSelect: (start, count) => onChange({ rentalDate: start, endDate: count ? rentalMonthEnd(start, count) : '' }),
      } },
      onChange: ({ target: { value } }) => {
        onChange({ rentalDate: value, endDate: months ? rentalMonthEnd(value, months) : endDate })
      },
    },
    end: {
      min: validRentalDate(rentalDate) ? rentalDate : minDate, max: maxDate,
      onChange: ({ target: { value } }) => onChange({ rentalDate, endDate: value }),
    },
  }
}
