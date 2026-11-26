import { forwardRef } from 'react'
import FormField from './FormField'
import RentalDateField from './RentalDateField'
import { useLanguage } from '../contexts/LanguageContext'
import { validRentalDate } from '../utils/processes'
import { rentalMonthEnd, rentalMonths } from '../utils/rentalPeriod'

const RentalPeriodFields = forwardRef(function RentalPeriodFields({
  idPrefix, rentalDate, endDate, onChange, disabled, errors = {},
}, ref) {
  const { t } = useLanguage()
  const months = rentalMonths(rentalDate, endDate)
  return <div className="form-grid">
    <div className="form-grid form-grid--2">
      <RentalDateField ref={ref} id={`${idPrefix}-rentalDate`} label={t('process.rentalDate')}
        required min="1000-01-01" value={rentalDate} disabled={disabled} error={errors.rentalDate ? t(errors.rentalDate) : ''}
        onChange={(event) => {
          const next = event.target.value
          onChange({ rentalDate: next, endDate: months ? rentalMonthEnd(next, months) : endDate })
        }} />
      <RentalDateField id={`${idPrefix}-endDate`} label={t('process.endDate')}
        optional min={validRentalDate(rentalDate) ? rentalDate : '1000-01-01'} value={endDate}
        disabled={disabled} error={errors.endDate ? t(errors.endDate) : ''}
        onChange={(event) => onChange({ rentalDate, endDate: event.target.value })} />
    </div>
    <FormField id={`${idPrefix}-duration`} label={t('rentalPeriod.duration')} value={String(months)}
      disabled={disabled || !validRentalDate(rentalDate)}
      hint={t('rentalPeriod.hint')}
      onChange={(event) => {
        const next = Number(event.target.value)
        onChange({ rentalDate, endDate: next ? rentalMonthEnd(rentalDate, next) : '' })
      }}>
      <option value="">{t('rentalPeriod.manual')}</option>
      {Array.from({ length: 12 }, (_, index) => index + 1).map((count) =>
        <option key={count} value={count} disabled={!rentalMonthEnd(rentalDate, count)}>
          {t(count === 1 ? 'rentalPeriod.oneMonth' : 'rentalPeriod.months', { count })}
        </option>)}
    </FormField>
  </div>
})

export default RentalPeriodFields
