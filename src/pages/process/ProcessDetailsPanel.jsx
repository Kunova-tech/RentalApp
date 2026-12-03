import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { agreementApi } from '../../api/agreementApi'
import SidePanel from '../../components/SidePanel'
import { DetailRow, DetailSection } from '../../components/DetailList'
import { PencilIcon, RefreshIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { canAccess } from '../../utils/permissions'
import { processApi } from '../../api/processApi'
import MachineSummary from './MachineSummary'
import { displayNameOf } from '../../utils/customers'
import { formatDate, formatDateTime } from '../../utils/dates'

export default function ProcessDetailsPanel({ id, onClose, onEdit }) {
  const { t, lang } = useLanguage()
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
  return <SidePanel open title={t('process.view')} icon={RefreshIcon} onRequestClose={onClose} actions={{ onCancel: onClose, cancelLabel: t('form.close'), primary: process && onEdit ? { label: t('row.edit'), icon: PencilIcon, onClick: () => onEdit(process) } : undefined }}>
    {error ? <div role="alert"><p>{error}</p><button className="btn" type="button" onClick={() => { setError(''); setRetry((n) => n + 1) }}>{t('customer.retry')}</button></div> : !process ? <p role="status">{t('process.loading')}</p> : <>
      <DetailSection icon={RefreshIcon} title={t('nav.process')}>
        <DetailRow label={t('process.id')} value={process.processNumber} copy />
        <DetailRow label={t('process.machineUnitNo')} value={process.machine.unitNo} copy />
        <DetailRow label={t('process.machineTesNo')} value={process.machine.tesNo} copy />
        <DetailRow label={t('process.customer')} value={process.customer ? displayNameOf(process.customer) : ''} />
        <DetailRow label={t('process.price')} value={process.price == null ? '' : process.price.toLocaleString('en-MY', { style: 'currency', currency: 'MYR' })} />
        <DetailRow label={t('process.rentalDate')} value={formatDate(process.rentalDate)} />
        <DetailRow label={t('process.endDate')} value={formatDate(process.endDate)} />
        <DetailRow label={t('process.returnStatus')} value={t(process.returnedAt ? 'process.returned' : 'process.notReturned')} />
        {process.returnedAt && <DetailRow label={t('process.returnedAt')} value={formatDateTime(process.returnedAt, lang === 'zh' ? 'zh-MY' : 'en-MY')} />}
        <DetailRow label={t('customer.col.createdAt')} value={formatDateTime(process.createdAt, lang === 'zh' ? 'zh-MY' : 'en-MY')} />
        <DetailRow label={t('process.updatedAt')} value={formatDateTime(process.updatedAt, lang === 'zh' ? 'zh-MY' : 'en-MY')} />
      </DetailSection>
      {canViewAgreements && <DetailSection icon={RefreshIcon} title={t('nav.agreement')}>
        {agreementError ? <div role="alert"><p>{agreementError}</p><button type="button" className="btn" onClick={() => { setAgreementError(''); setAgreementRetry((n) => n + 1) }}>{t('customer.retry')}</button></div>
          : !agreements ? <p role="status">{t('process.loading')}</p>
          : !agreements.length ? <p>{t('process.noAgreements')}</p>
          : agreements.map((agreement) => <DetailRow key={agreement.id} label={t(`agreement.tab.${agreement.kind}`)}
            value={<Link to={`/agreement?id=${agreement.id}`} state={{ fromProcessId: id }}>{agreement.number}</Link>} />)}
      </DetailSection>}
      <MachineSummary machine={process.machine} />
    </>}
  </SidePanel>
}
