import { CalendarIcon } from './icons'
import { dateFromInput, dateInputValue } from '../utils/dates'
import '../styles/DateInput.css'

// The visible text has a fixed format; the native picker only supplies ISO values.
export default function DateInput({ value, onChange, className = '', ...props }) {
  return <span className={`${className} fixed-date-input`}>
    <input {...props} className="fixed-date-input__text" type="text" inputMode="numeric"
      autoComplete="off" placeholder="dd/mm/yyyy" maxLength={10} value={dateInputValue(value)}
      onChange={(event) => {
        const next = dateFromInput(event.target.value)
        if (next !== null) onChange({ target: { value: next } })
      }} />
    <span className="fixed-date-input__picker">
      <CalendarIcon width={16} height={16} aria-hidden="true" />
      <input type="date" aria-label={props['aria-label'] || 'dd/mm/yyyy'} disabled={props.disabled}
        value={/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value : ''} onChange={onChange} />
    </span>
  </span>
}
