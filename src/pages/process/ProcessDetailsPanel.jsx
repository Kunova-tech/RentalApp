import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { agreementApi } from '../../api/agreementApi'
import SidePanel from '../../components/SidePanel'
import HoverTip from '../../components/HoverTip'
import { DetailNote, DetailRow, DetailSection } from '../../components/DetailList'
import { FileCheckIcon, PencilIcon, RefreshIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { canAccess } from '../../utils/permissions'
import { processApi } from '../../api/processApi'
import MachineSummary from './MachineSummary'
import { displayNameOf } from '../../utils/customers'
import { formatDate, formatHoverTime } from '../../utils/dates'

function dateWithHoverTime(value) {
  const date = formatDate(value)
  if (!date) return ''
  return <HoverTip tip={formatHoverTime(value)}><time dateTime={value}>{date}</time></HoverTip>
}

const money = new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR' })

export default function ProcessDetailsPanel({ id, onClose, onEdit }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const canViewAgreements = canAccess(user, 'agreement')
  const [process, setProcess] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [agreements, setAgreements] = useState(null)
  const [agreementError, setAgreementError] = useState('')
  const [agreementRetry, setAgreementRetry] = useState(0)
  useEffect(() => {
    if (!canViewAgreements) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      agreementApi.forProcess(id, controller.signal)
        .then((rows) => { if (!controller.signal.aborted) setAgreements(rows) })
        .catch(() => { if (!controller.signal.aborted) setAgreementError(t('agreement.loadError')) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [id, agreementRetry, t, canViewAgreements])
  useEffect(() => {
    let active = true
    processApi.get(id).then((row) => { if (active) setProcess(row) }).catch((e) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [id, retry])
  return <SidePanel open title={process?.processNumber || t('process.view')} icon={RefreshIcon} onRequestClose={onClose} actions={{ onCancel: onClose, cancelLabel: t('form.close'), primary: process && onEdit ? { label: t('process.edit'), icon: PencilIcon, onClick: () => onEdit(process) } : undefined }}>
    {error ? <div role="alert"><p>{error}</p><button className="btn" type="button" onClick={() => { setError(''); setRetry((n) => n + 1) }}>{t('customer.retry')}</button></div> : !process ? <p role="status">{t('process.loading')}</p> : <>
      <DetailSection icon={RefreshIcon} tone="teal" title={t('nav.process')} className="detail-section--paired detail-section--lead-row">
        <DetailRow label={t('process.id')} value={process.processNumber} copy />
        {/* <DetailRow label={t('process.machineUnitNo')} value={process.machine.unitNo} copy />
        <DetailRow label={t('process.machineTesNo')} value={process.machine.tesNo} copy /> */}
        <DetailRow label={t('process.customer')} value={process.customer ? displayNameOf(process.customer) : ''} />
        <DetailRow label={t('process.returnStatus')} value={t(process.returnedAt ? 'process.returned' : 'process.notReturned')} />
        {process.rate != null && <DetailRow label={t('process.rate')}
          value={process.rateUnit ? `${money.format(process.rate)} / ${t(`process.rateUnit.${process.rateUnit}`)}` : money.format(process.rate)} />}
        <DetailRow label={t('process.price')} value={process.price == null ? '' : money.format(process.price)} />
        <DetailRow label={t('process.rentalDate')} value={formatDate(process.rentalDate)} />
        <DetailRow label={t('process.endDate')} value={formatDate(process.endDate)} />
        <DetailRow label={t('customer.col.createdAt')} value={dateWithHoverTime(process.createdAt)} />
        <DetailRow label={t('process.updatedAt')} value={dateWithHoverTime(process.updatedAt)} />
      </DetailSection>
      {canViewAgreements && <DetailSection icon={FileCheckIcon} tone="violet" title={t('nav.agreement')}
        className={!agreementError && agreements?.length > 1 ? 'detail-section--paired process-agreements' : undefined}>
        {agreementError ? <div role="alert"><p>{agreementError}</p><button type="button" className="btn" onClick={() => { setAgreementError(''); setAgreementRetry((n) => n + 1) }}>{t('customer.retry')}</button></div>
          : !agreements ? <p role="status">{t('process.loading')}</p>
          : !agreements.length ? <DetailNote>{t('process.noAgreements')}</DetailNote>
          : agreements.map((agreement) => <DetailRow key={agreement.id} label={t(`agreement.tab.${agreement.kind}`)}
            value={<Link to={`/agreement?id=${agreement.id}`} state={{ fromProcessId: id }}>{agreement.number}</Link>} />)}
      </DetailSection>}
      <MachineSummary machine={process.machine} />
    </>}
  </SidePanel>
}
