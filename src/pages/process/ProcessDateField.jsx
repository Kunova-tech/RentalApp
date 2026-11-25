import { forwardRef } from 'react'
import FormField from '../../components/FormField'
import { CalendarIcon } from '../../components/icons'
import { validRentalDate } from '../../utils/processes'
import { dateFromInput, dateInputValue } from '../../utils/dates'

const ProcessDateField = forwardRef(function ProcessDateField({ value, onChange, min, max = '9999-12-31', className = '', ...props }, ref) {
  return <FormField {...props} className={`process-date-field ${className}`} ref={ref} type="text" placeholder="dd/mm/yyyy" inputMode="numeric" maxLength={10}
    value={dateInputValue(value)} onChange={(event) => {
      const date = dateFromInput(event.target.value)
      if (date !== null) onChange({ target: { value: date } })
    }} action={<span className="form-field__action process-date-picker">
      <CalendarIcon width={20} height={20} aria-hidden="true" />
      <input type="date" aria-label={props.label} title={props.label} disabled={props.disabled}
        min={min} max={max} value={validRentalDate(value) ? value : ''} onChange={onChange} />
    </span>} />
})

export default ProcessDateField
