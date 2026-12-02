import { validRentalDate } from './processes.js'

export function formatRentalDays(start, end) {
  if (!validRentalDate(start) || !validRentalDate(end) || end < start) return ''
  const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1
  return days === 1 ? '1 day' : `${days} days`
}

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

export function rentalPeriodCalendar({ rentalDate, endDate, onChange, t }) {
  const months = rentalMonths(rentalDate, endDate)
  const minDate = '1000-01-01'
  const maxDate = '9999-12-31'
  return {
    start: {
      min: minDate, max: maxDate,
      period: { endDate, onChange, shortcuts: {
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
