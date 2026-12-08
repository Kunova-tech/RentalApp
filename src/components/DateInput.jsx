import CalendarPicker from './CalendarPicker'
import { dateFromInput, dateInputValue } from '../utils/dates'
import '../styles/DateInput.css'

// The visible text has a fixed format; the calendar supplies ISO values.
export default function DateInput({ value, onChange, className = '', period, anchorSelector = '.fixed-date-input', ...props }) {
  return <span className={`${className} fixed-date-input`}>
    <input {...props} className="fixed-date-input__text" type="text" inputMode="numeric"
      autoComplete="off" placeholder="dd/mm/yyyy" maxLength={10} value={dateInputValue(value)}
      onChange={(event) => {
        const next = dateFromInput(event.target.value)
        if (next !== null) onChange({ target: { value: next } })
      }} />
    <span className="fixed-date-input__picker">
      <CalendarPicker label={props['aria-label']} disabled={props.disabled}
        min={props.min} max={props.max} value={value} onChange={onChange} period={period} anchorSelector={anchorSelector} />
    </span>
  </span>
}
