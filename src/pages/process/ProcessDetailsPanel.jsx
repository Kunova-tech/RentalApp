import { useEffect, useState } from 'react'
import SidePanel from '../../components/SidePanel'
import { DetailRow, DetailSection } from '../../components/DetailList'
import { PencilIcon, RefreshIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { processApi } from '../../api/processApi'
import MachineSummary from './MachineSummary'
import { displayNameOf } from '../../utils/customers'

export default function ProcessDetailsPanel({ id, onClose, onEdit }) {
  const { t, lang } = useLanguage()
  const [process, setProcess] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    processApi.get(id).then((row) => { if (active) setProcess(row) }).catch((e) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [id, retry])
  return <SidePanel open title={t('process.view')} icon={RefreshIcon} onRequestClose={onClose} actions={{ onCancel: onClose, cancelLabel: t('form.close'), primary: process ? { label: t('row.edit'), icon: PencilIcon, onClick: () => onEdit(process) } : undefined }}>
    {error ? <div role="alert"><p>{error}</p><button className="btn" type="button" onClick={() => { setError(''); setRetry((n) => n + 1) }}>{t('customer.retry')}</button></div> : !process ? <p role="status">{t('process.loading')}</p> : <>
      <DetailSection icon={RefreshIcon} title={t('nav.process')}>
        <DetailRow label={t('process.machineUnitNo')} value={process.machine.unitNo} copy />
        <DetailRow label={t('process.machineTesNo')} value={process.machine.tesNo} copy />
        <DetailRow label={t('process.customer')} value={process.customer ? displayNameOf(process.customer) : ''} />
        <DetailRow label={t('process.price')} value={process.price == null ? '' : process.price.toLocaleString('en-MY', { style: 'currency', currency: 'MYR' })} />
        <DetailRow label={t('process.rentalDate')} value={process.rentalDate} />
        <DetailRow label={t('process.endDate')} value={process.endDate} />
        <DetailRow label={t('process.returnStatus')} value={t(process.returnedAt ? 'process.returned' : 'process.notReturned')} />
        {process.returnedAt && <DetailRow label={t('process.returnedAt')} value={new Date(process.returnedAt).toLocaleString(lang === 'zh' ? 'zh-MY' : 'en-MY')} />}
        <DetailRow label={t('customer.col.createdAt')} value={new Date(process.createdAt).toLocaleString(lang === 'zh' ? 'zh-MY' : 'en-MY')} />
        <DetailRow label={t('process.updatedAt')} value={process.updatedAt ? new Date(process.updatedAt).toLocaleString(lang === 'zh' ? 'zh-MY' : 'en-MY') : ''} />
      </DetailSection>
      <MachineSummary machine={process.machine} />
    </>}
  </SidePanel>
}
