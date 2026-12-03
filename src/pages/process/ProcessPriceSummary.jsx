import { useLanguage } from '../../contexts/LanguageContext'
import { CalendarIcon } from '../../components/icons'
import { formatDate } from '../../utils/dates'
import { malaysiaDate } from '../../utils/processAgreements'

const currency = new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR' })

export default function ProcessPriceSummary({ rows, period, companies = [] }) {
  const { t } = useLanguage()
  const useSelectedRange = period.preset !== 'all'
  let from = useSelectedRange ? period.from : ''
  let to = useSelectedRange ? period.to : ''
  let cents = 0
  for (const row of rows) {
    cents += Math.round((row.price ?? 0) * 100)
    if (!useSelectedRange) {
      const day = malaysiaDate(row.createdAt)
      if (day && (!from || day < from)) from = day
      if (day && day > to) to = day
    }
  }
  const dateRange = from === to
    ? formatDate(from)
    : t('process.priceDateRange', { from: formatDate(from), to: formatDate(to) })

  return (
    <div className="data-footer__summary" aria-live="polite">
      <div className="data-footer__criteria">
        <span className="data-footer__range">
          <CalendarIcon width={16} height={16} aria-hidden="true" />
          <span>{dateRange || '-'}</span>
        </span>
        {companies.length > 0 && <span className="data-footer__filter">
          <strong>{t('process.customer')}</strong> {companies.join(', ')}
        </span>}
      </div>
      <span className="data-footer__total">
        <span>{t('machine.processRevenue')}</span>
        <strong>{currency.format(cents / 100)}</strong>
      </span>
    </div>
  )
}
