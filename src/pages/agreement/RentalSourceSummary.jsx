import { useLanguage } from '../../contexts/LanguageContext'
import { formatDate } from '../../utils/dates'
import { machineTypeLabel } from '../../utils/machineOptions'
import { malaysiaDate } from '../../utils/processAgreements'
import { formatMoney } from './agreementTemplate'

const RETURN_STATUS_ORDER = { pending: 0, reissue: 1, unavailable: 2, returned: 3 }
const RETURN_STATUS_LABELS = {
  pending: 'process.notReturned', reissue: 'agreement.returnCanBeReissued',
  unavailable: 'agreement.rentalEquipmentUnavailable', returned: 'process.returned',
}

function money(value) {
  if (value == null || String(value).trim() === '') return ''
  const number = Number(String(value).replace(/,/g, ''))
  return Number.isFinite(number) ? `RM ${formatMoney(number)}` : ''
}

function SummaryRows({ rows }) {
  return <dl className="agr-rental-summary__rows">
    {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}
  </dl>
}

export default function RentalSourceSummary({ summary }) {
  const { t } = useLanguage()
  const date = (value) => formatDate(value) || '—'
  const equipment = summary.equipment.toSorted((a, b) => RETURN_STATUS_ORDER[a.status] - RETURN_STATUS_ORDER[b.status])
  return <div className="agr-rental-summary">
    <section className="agr-rental-summary__overview" aria-label={t('agreement.returnRentalSource')}>
      {summary.customer && <h3>{summary.customer}</h3>}
      <SummaryRows rows={[
        [t('agreementReport.number'), summary.number || '—'],
        [t('agreement.rentalCreatedDate'), date(malaysiaDate(summary.createdAt))],
        [t('agreementReport.hireFrom'), date(summary.hireFrom)],
        [t('agreementReport.hireTo'), date(summary.hireTo)],
      ]} />
      <div className="agr-rental-summary__charges">
        <SummaryRows rows={[
          [t('agreement.rentalSubtotal'), money(summary.rental)],
          [t('agreement.mobDemob'), money(summary.mobDemob ?? 0)],
        ]} />
        <div className="agr-rental-summary__amount">
          <span>{t('agreementReport.total')}</span><strong>{money(summary.total)}</strong>
        </div>
      </div>
    </section>
    <h3>{t('agreement.rentalEquipment')}</h3>
    <ul className="agr-rental-summary__equipment">
      {equipment.map(({ item, machine, amount, status, startsOn }, index) => <li key={item.id ?? index}>
        <div className="agr-rental-summary__equipment-heading">
          <strong>{item.unit || '—'}</strong>
          <span className={`badge ${status === 'returned' ? 'badge--green' : 'badge--grey'}`}>
            {status === 'unavailable' && startsOn ? t('agreement.rentalStartsOn', { date: date(startsOn) }) : t(RETURN_STATUS_LABELS[status])}
          </span>
        </div>
        <SummaryRows rows={[
          // [t('process.id'), item.process.processNumber],
          // [t('agreement.equipmentDescription'), item.title],
          [t('machine.col.type'), machine.type && machineTypeLabel(machine.type)],
          [t('machine.col.unitNo'), machine.type && machineTypeLabel(machine.unitNo)],
          // [t('machine.col.brand'), machine.brand],
          [t('machine.col.model'), machine.model],
          // [t('machine.col.tesNo'), machine.tesNo],
          [t('agreement.equipmentSerial'), machine.serialNo],
          [t('machineField.frpValue'), money(machine.frpValue)],
          [t('agreement.equipmentRate'), [money(item.rate), item.per].filter(Boolean).join(' / ')],
          // [t('agreement.equipmentQuantity'), item.qty],
        ].filter(([, value]) => value != null && value !== '')} />
        <div className="agr-rental-summary__amount">
          <span>{t('agreement.equipmentAmount')}</span><strong>{money(amount)}</strong>
        </div>
      </li>)}
    </ul>
  </div>
}
