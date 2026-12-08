import { useEffect, useRef, useState } from 'react'
import SidePanel from '../../components/SidePanel'
import FormField from '../../components/FormField'
import ConfirmDialog from '../../components/ConfirmDialog'
import { AlertIcon, PencilIcon, UserPlusIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { accountApi } from '../../api/accountApi'
import { employeeErrors } from '../../utils/employees'
import { DEFAULT_ROLE_ID } from '../../utils/permissions'
import '../../styles/Form.css'

export default function AddEmployeePanel({ employee, roles, onClose, onSaved }) {
  const { t } = useLanguage()
  const [values, setValues] = useState({ name: employee?.name ?? '', username: employee?.username ?? '', password: '', confirm: '', currentPassword: '' })
  const superAdmin = employee?.role === 'super_admin'
  const initialRole = employee?.roleId ?? DEFAULT_ROLE_ID
  const [roleId, setRoleId] = useState(initialRole)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState({})
  const [summaryRequest, setSummaryRequest] = useState(0)
  const summaryRef = useRef(null)
  const labels = { name: 'employee.name', username: 'login.username', currentPassword: 'employee.currentPassword', password: 'login.password', confirm: 'employee.confirmPassword' }
  const errorKeys = Object.keys(labels).filter((key) => fields[key])
  useEffect(() => {
    if (summaryRequest) summaryRef.current?.focus()
  }, [summaryRequest])
  const [discard, setDiscard] = useState(false)
  const saving = useRef(false)
  const dirty = values.name !== (employee?.name ?? '') || values.username !== (employee?.username ?? '') || values.password !== '' || values.confirm !== '' || values.currentPassword !== '' || roleId !== initialRole
  const close = () => { if (!saving.current) { if (dirty) setDiscard(true); else onClose() } }
  const validate = (next) => employeeErrors(next, { editing: Boolean(employee), superAdmin })
  const change = (name) => (event) => {
    const next = { ...values, [name]: event.target.value }
    setValues(next)
    const errors = validate(next)
    setFields((current) => Object.fromEntries(Object.keys(current).map((key) => [key, errors[key]])))
  }
  const field = (name) => ({
    value: values[name], disabled: busy, onChange: change(name),
    onBlur: () => setFields((current) => ({ ...current, [name]: validate(values)[name] })),
    error: fields[name] ? t(fields[name]) : '',
  })
  const submit = async (event) => {
    event.preventDefault()
    if (saving.current) return
    const errors = validate(values)
    setFields(errors)
    setError('')
    if (Object.keys(errors).length) {
      setSummaryRequest((request) => request + 1)
      return
    }
    saving.current = true
    setBusy(true)
    setError('')
    try {
      const payload = !superAdmin && (!employee || roleId !== initialRole) ? { ...values, roleId } : values
      const saved = employee ? await accountApi.update(employee.id, payload) : await accountApi.create(payload)
      onSaved(saved, { passwordChanged: Boolean(values.password) })
    }
    catch (failure) { setError(failure.message); setSummaryRequest((request) => request + 1) }
    finally { saving.current = false; setBusy(false) }
  }
  return <SidePanel open title={t(employee ? 'employee.edit' : 'employee.add')} icon={employee ? PencilIcon : UserPlusIcon} onRequestClose={close} actions={{
    onCancel: close,
    busy,
    save: { form: 'employee-form', label: t(employee ? 'employee.saveChanges' : 'employee.add'), busyLabel: t('employee.saving'), disabled: Boolean(employee && !dirty) },
  }}>
    <form id="employee-form" onSubmit={submit} noValidate>
      {error && <div className="form-summary" role="alert" ref={summaryRef} tabIndex={-1}>{error}</div>}
      {summaryRequest > 0 && errorKeys.length > 0 && <div className="form-summary" role="alert" ref={summaryRef} tabIndex={-1}>
        <AlertIcon width={20} height={20} />
        <div>
          <strong>{errorKeys.length === 1 ? t('form.fixOne') : t('form.fixMany', { count: errorKeys.length })}</strong>
          <ul>{errorKeys.map((key) => <li key={key}>
            <a href={`#employee-${key}`} onClick={(event) => {
              event.preventDefault()
              document.getElementById(`employee-${key}`)?.focus()
            }}>{t(labels[key])}</a>
          </li>)}</ul>
        </div>
      </div>}
      <section className="form-section form-grid">
        <FormField id="employee-name" label={t('employee.name')} required maxLength={120} autoComplete="name" {...field('name')} />
        <FormField id="employee-username" label={t('login.username')} required minLength={3} maxLength={80} autoComplete="off" readOnly={superAdmin} {...field('username')} />
        {!superAdmin && <FormField id="employee-role" label={t('employee.role')} required value={roleId} disabled={busy}
          onChange={(event) => setRoleId(event.target.value)}>
          {roles.map((role) => <option key={role.id} value={role.id}>
            {role.id === DEFAULT_ROLE_ID ? t('employee.employee') : role.name}
          </option>)}
        </FormField>}
        {superAdmin && <FormField id="employee-currentPassword" label={t('employee.currentPassword')} type="password" required={Boolean(values.password)} maxLength={128} autoComplete="current-password" {...field('currentPassword')} />}
        <FormField id="employee-password" label={t('login.password')} hint={t(employee ? 'employee.keepPassword' : 'employee.passwordHint')} optional={Boolean(employee)} required={!employee} type="password" minLength={10} maxLength={128} autoComplete="new-password" {...field('password')} />
        <FormField id="employee-confirm" label={t('employee.confirmPassword')} required={!employee || Boolean(values.password)} type="password" maxLength={128} autoComplete="new-password" {...field('confirm')} />
        <p className="form-section__note">{t('employee.accessNote')}</p>
      </section>
    </form>
    <ConfirmDialog open={discard} title={t('form.discard.title')} text={t('form.discard.text')} keepLabel={t('form.discard.keep')} confirmLabel={t('form.discard.confirm')} onKeep={() => setDiscard(false)} onConfirm={onClose} />
  </SidePanel>
}
