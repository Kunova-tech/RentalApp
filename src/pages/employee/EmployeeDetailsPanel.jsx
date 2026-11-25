import { useEffect, useState } from 'react'
import SidePanel from '../../components/SidePanel'
import { DetailRow, DetailSection } from '../../components/DetailList'
import { PencilIcon, UserIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { accountApi } from '../../api/accountApi'
import { useAuth } from '../../contexts/AuthContext'
import { formatDateTime } from '../../utils/dates'

export default function EmployeeDetailsPanel({ employeeId, onClose, onEdit }) {
  const { t, lang } = useLanguage()
  const { user } = useAuth()
  const [employee, setEmployee] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    accountApi.get(employeeId).then((row) => { if (active) setEmployee(row) }).catch((failure) => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [employeeId, retry])
  return <SidePanel open title={t('employee.view')} icon={UserIcon} onRequestClose={onClose} actions={{
    onCancel: onClose,
    cancelLabel: t('employee.close'),
    primary: employee && (employee.role === 'employee' || employee.id === user?.id)
      ? { label: t('row.edit'), icon: PencilIcon, onClick: () => onEdit(employee) }
      : undefined,
  }}>
    {error ? <div role="alert"><p>{error}</p><button type="button" className="btn" onClick={() => { setError(''); setRetry((n) => n + 1) }}>{t('customer.retry')}</button></div> : !employee ? <p role="status">{t('employee.loading')}</p> :
      <DetailSection icon={UserIcon} title={t('nav.employee')}>
        <DetailRow label={t('employee.name')} value={employee.name} />
        <DetailRow label={t('login.username')} value={employee.username} copy />
        <DetailRow label={t('employee.role')} value={t(employee.role === 'super_admin' ? 'employee.superAdmin' : 'employee.employee')} />
        <DetailRow label={t('customer.col.createdAt')} value={formatDateTime(employee.createdAt, lang === 'zh' ? 'zh-MY' : 'en-MY')} />
      </DetailSection>}
  </SidePanel>
}
