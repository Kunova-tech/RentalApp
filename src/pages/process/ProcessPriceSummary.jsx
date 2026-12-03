import { useLanguage } from '../../contexts/LanguageContext'
import { CalendarIcon } from '../../components/icons'
import { formatDate } from '../../utils/dates'
import { malaysiaDate } from '../../utils/processAgreements'

const currency = new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR' })

export default function ProcessPriceSummary({ rows, period, query, machines = [], companies = [] }) {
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
  const filters = [
    ['nav.machine', machines.join(', ')],
    ['process.customer', companies.join(', ')],
    ['table.search', query.trim()],
  ]

  return (
    <div className="data-footer__summary" aria-live="polite">
      <div className="data-footer__criteria">
        <span className="data-footer__range">
          <CalendarIcon width={16} height={16} aria-hidden="true" />
          <span>{dateRange || '-'}</span>
        </span>
        {filters.filter(([, value]) => value).map(([key, value]) => (
          <span className="data-footer__filter" key={key}>
            <strong>{t(key)}</strong> {value}
          </span>
        ))}
      </div>
      <span className="data-footer__total">
        <span>{t('process.totalPrice')}</span>
        <strong>{currency.format(cents / 100)}</strong>
      </span>
    </div>
  )
}
