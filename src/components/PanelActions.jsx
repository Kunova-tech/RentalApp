import { useLanguage } from '../contexts/LanguageContext'
import SaveButton from './SaveButton'
import '../styles/Form.css'

// Shared footer for create/edit forms and read-only detail panels.
// save: { form, label, busyLabel, disabled }
// primary: { label, onClick, icon, disabled } for actions such as Edit.
export default function PanelActions({ onCancel, cancelLabel, busy = false, save, primary, content, primaryActionRef }) {
  const { t } = useLanguage()
  const Icon = primary?.icon
  return (
    <div className="form-actions">
      {content}
      <button type="button" className="btn" onClick={onCancel} disabled={busy}>{cancelLabel ?? t('form.cancel')}</button>
      {save && <SaveButton form={save.form} busy={busy} busyLabel={save.busyLabel} disabled={save.disabled}>{save.label}</SaveButton>}
      {primary && <button ref={primaryActionRef} type="button" className="btn btn--primary" onClick={primary.onClick} disabled={busy || primary.disabled}>
        {Icon && <Icon width={18} height={18} />}
        {primary.label}
      </button>}
    </div>
  )
}
