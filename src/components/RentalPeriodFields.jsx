import { forwardRef } from 'react'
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
        period={{ endDate, onChange, shortcuts: {
          label: t('rentalPeriod.duration'),
          options: [{ value: '', label: t('rentalPeriod.manual') },
            ...Array.from({ length: 12 }, (_, index) => ({ value: index + 1,
              label: t(index === 0 ? 'rentalPeriod.oneMonth' : 'rentalPeriod.months', { count: index + 1 }) }))],
          isDisabled: (start, count) => !validRentalDate(start) || Boolean(count && !rentalMonthEnd(start, count)),
          onSelect: (start, count) => onChange({ rentalDate: start, endDate: count ? rentalMonthEnd(start, count) : '' }),
        } }}
        onChange={(event) => {
          const next = event.target.value
          onChange({ rentalDate: next, endDate: months ? rentalMonthEnd(next, months) : endDate })
        }} />
      <RentalDateField id={`${idPrefix}-endDate`} label={t('process.endDate')}
        optional min={validRentalDate(rentalDate) ? rentalDate : '1000-01-01'} value={endDate}
        disabled={disabled} error={errors.endDate ? t(errors.endDate) : ''}
        onChange={(event) => onChange({ rentalDate, endDate: event.target.value })} />
    </div>
  </div>
})

export default RentalPeriodFields
