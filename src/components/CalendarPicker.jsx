import { useState } from 'react'
import DateRangePicker, { dayKey } from './DateRangePicker'
import { validRentalDate } from '../utils/processes'

export default function CalendarPicker({ value, onChange, min, max, disabled, label, period, anchorSelector }) {
  const [today] = useState(() => dayKey(new Date()))
  const date = validRentalDate(value) ? value : today
  const anchor = min && date < min ? min : max && date > max ? max : date
  return <DateRangePicker single rangeSelection={Boolean(period)}
    value={{ from: validRentalDate(value) ? value : '', to: period ? period.endDate || anchor : anchor }}
    onChange={period ? ({ from, to }) => period.onChange({ rentalDate: from, endDate: to }) : ({ to }) => onChange({ target: { value: to } })}
    min={min} max={max} disabled={disabled} label={label} shortcuts={period?.shortcuts} anchorSelector={anchorSelector} />
}
