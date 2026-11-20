import BadgeToggle from './BadgeToggle'
import { useLanguage } from '../contexts/LanguageContext'

export default function StatusToggle({ value = 'enable', label, onChange, disabled }) {
  const { t } = useLanguage()
  return <BadgeToggle value={value} label={`${t('status.label')} - ${label}`} onChange={onChange} disabled={disabled}
    options={[
      { value: 'enable', label: t('status.enable'), badge: 'badge--green' },
      { value: 'disable', label: t('status.disable'), badge: 'badge--grey' },
    ]} switchTo={(status) => t('status.switchTo', { status })} />
}
