import Dropdown from './Dropdown'
import { CheckCircleIcon } from './icons'
import { useLanguage } from '../contexts/LanguageContext'

export default function StatusFilter({ table, onChange }) {
  const { t } = useLanguage()
  const status = table.filter('status', [])

  return (
    <Dropdown filterIcon={CheckCircleIcon} aria-label={t('status.label')} value={status.selected[0] ?? ''}
      onChange={({ target }) => {
        status.onChange(target.value ? [target.value] : [])
        onChange?.()
      }}>
      <option value="">{t('status.label')} · {t('machine.filter.all')}</option>
      <option value="enable">{t('status.label')} · {t('status.enable')}</option>
      <option value="disable">{t('status.label')} · {t('status.disable')}</option>
    </Dropdown>
  )
}
