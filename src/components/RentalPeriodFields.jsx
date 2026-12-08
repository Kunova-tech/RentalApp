import { forwardRef } from 'react'
import RentalDateField from './RentalDateField'
import { useLanguage } from '../contexts/LanguageContext'
import { rentalPeriodCalendar } from '../utils/rentalPeriod'

const RentalPeriodFields = forwardRef(function RentalPeriodFields({
  idPrefix, rentalDate, endDate, onChange, disabled, errors = {},
}, ref) {
  const { t } = useLanguage()
  const { start, end } = rentalPeriodCalendar({ rentalDate, endDate, onChange, t })
  return <div className="form-grid">
    <div className="form-grid form-grid--2">
      <RentalDateField {...start} ref={ref} id={`${idPrefix}-rentalDate`} label={t('process.rentalDate')}
        required value={rentalDate} disabled={disabled} error={errors.rentalDate ? t(errors.rentalDate) : ''} />
      <RentalDateField {...end} id={`${idPrefix}-endDate`} label={t('process.endDate')}
        optional value={endDate} disabled={disabled} error={errors.endDate ? t(errors.endDate) : ''} />
    </div>
  </div>
})

export default RentalPeriodFields
