import { useRef, useState } from 'react'
import SidePanel from '../../components/SidePanel'
import FormField from '../../components/FormField'
import ConfirmDialog from '../../components/ConfirmDialog'
import { PencilIcon, UserPlusIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { accountApi } from '../../api/accountApi'
import '../../styles/Form.css'

export default function AddEmployeePanel({ employee, onClose, onSaved }) {
  const { t } = useLanguage()
  const [values, setValues] = useState({ name: employee?.name ?? '', username: employee?.username ?? '', password: '', confirm: '', currentPassword: '' })
  const superAdmin = employee?.role === 'super_admin'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [discard, setDiscard] = useState(false)
  const saving = useRef(false)
  const dirty = values.name !== (employee?.name ?? '') || values.username !== (employee?.username ?? '') || values.password !== '' || values.confirm !== '' || values.currentPassword !== ''
  const close = () => { if (!saving.current) { if (dirty) setDiscard(true); else onClose() } }
  const submit = async (event) => {
    event.preventDefault()
    if (saving.current) return
    if (values.password !== values.confirm) { setError(t('employee.passwordMismatch')); return }
    saving.current = true
    setBusy(true)
    setError('')
    try { const saved = employee ? await accountApi.update(employee.id, values) : await accountApi.create(values); onSaved(saved, { passwordChanged: Boolean(values.password) }) }
    catch (failure) { setError(failure.message) }
    finally { saving.current = false; setBusy(false) }
  }
  return <SidePanel open title={t(employee ? 'employee.edit' : 'employee.add')} icon={employee ? PencilIcon : UserPlusIcon} onRequestClose={close} footer={<>
    <button className="btn" type="button" disabled={busy} onClick={close}>{t('form.cancel')}</button>
    <button className="btn btn--primary" type="submit" form="employee-form" disabled={busy || (employee && !dirty)}>{t(busy ? 'employee.saving' : employee ? 'employee.saveChanges' : 'employee.add')}</button>
  </>}>
    <form id="employee-form" onSubmit={submit}>
      <section className="form-section form-grid">
        {error && <p role="alert">{error}</p>}
        <FormField id="employee-name" label={t('employee.name')} required maxLength={120} autoComplete="name" value={values.name} disabled={busy} onChange={(e) => setValues({ ...values, name: e.target.value })} />
        <FormField id="employee-username" label={t('login.username')} required minLength={3} maxLength={80} pattern="[a-zA-Z0-9][a-zA-Z0-9._@+\-]{2,79}" autoComplete="off" value={values.username} disabled={busy} readOnly={superAdmin} onChange={(e) => setValues({ ...values, username: e.target.value })} />
        {superAdmin && <FormField id="employee-current-password" label={t('employee.currentPassword')} type="password" required={Boolean(values.password)} maxLength={128} autoComplete="current-password" value={values.currentPassword} disabled={busy} onChange={(e) => setValues({ ...values, currentPassword: e.target.value })} />}
        <FormField id="employee-password" label={t('login.password')} hint={t(employee ? 'employee.keepPassword' : 'employee.passwordHint')} optional={Boolean(employee)} required={!employee} type="password" minLength={10} maxLength={128} autoComplete="new-password" value={values.password} disabled={busy} onChange={(e) => setValues({ ...values, password: e.target.value })} />
        <FormField id="employee-confirm" label={t('employee.confirmPassword')} required={!employee || Boolean(values.password)} type="password" autoComplete="new-password" value={values.confirm} disabled={busy} onChange={(e) => setValues({ ...values, confirm: e.target.value })} />
        <p className="form-section__note">{t('employee.accessNote')}</p>
      </section>
    </form>
    <ConfirmDialog open={discard} title={t('form.discard.title')} text={t('form.discard.text')} keepLabel={t('form.discard.keep')} confirmLabel={t('form.discard.confirm')} onKeep={() => setDiscard(false)} onConfirm={onClose} />
  </SidePanel>
}
