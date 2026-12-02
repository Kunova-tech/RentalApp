import { useState } from 'react'
import DateRangePicker from './DateRangePicker'
import { malaysiaDate } from '../utils/processAgreements'
import { validRentalDate } from '../utils/processes'

export default function CalendarPicker({ value, onChange, min, max, disabled, label, period, anchorSelector }) {
  const [today] = useState(() => malaysiaDate())
  const hasDate = validRentalDate(value)
  const date = hasDate ? value : today
  const anchor = min && date < min ? min : max && date > max ? max : date
  const end = hasDate && validRentalDate(period?.endDate) && period.endDate >= anchor ? period.endDate : anchor
  return <DateRangePicker single rangeSelection={Boolean(period)}
    value={{ from: anchor, to: end }}
    onChange={period ? ({ from, to }) => period.onChange({ rentalDate: from, endDate: to }) : ({ to }) => onChange({ target: { value: to } })}
    min={min} max={max} today={today} disabled={disabled} label={label} shortcuts={period?.shortcuts} anchorSelector={anchorSelector} />
}
