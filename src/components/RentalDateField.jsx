import { forwardRef } from 'react'
import FormField from './FormField'
import CalendarPicker from './CalendarPicker'
import { dateFromInput, dateInputValue } from '../utils/dates'

const RentalDateField = forwardRef(function RentalDateField({ value, onChange, min, max = '9999-12-31', className = '', period, ...props }, ref) {
  return <FormField {...props} className={`process-date-field ${className}`} ref={ref} type="text" placeholder="dd/mm/yyyy" inputMode="numeric" maxLength={10}
    value={dateInputValue(value)} onChange={(event) => {
      const date = dateFromInput(event.target.value)
      if (date !== null) onChange({ target: { value: date } })
    }} action={<span className="form-field__action process-date-picker">
      <CalendarPicker label={props.label} disabled={props.disabled} anchorSelector=".form-field__with-action"
        min={min} max={max} value={value} onChange={onChange} period={period} />
    </span>} />
})

export default RentalDateField
