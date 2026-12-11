import { useRef, useState } from 'react'
import { accountApi } from '../../api/accountApi'
import ConfirmDialog from '../../components/ConfirmDialog'
import FormField from '../../components/FormField'
import { CheckIcon, LockIcon, PlusIcon } from '../../components/icons'
import SidePanel from '../../components/SidePanel'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { CRUD_ACTIONS, CRUD_MODULES, DEFAULT_PERMISSIONS, DEFAULT_ROLE_ID, PERMISSION_MODULES, PROCESS_DEBUG_MODULES, VIEW_ONLY_MODULES, isAgreementActionPaused, permissionActions } from '../../utils/permissions'

const SUPER_ADMIN = { id: 'super_admin', permissions: { ...DEFAULT_PERMISSIONS, employee: 'view' } }
const NEW_ROLE = { id: '', name: '', permissions: {} }

const editableActions = Object.fromEntries(Object.keys(PERMISSION_MODULES).map((module) => [
  module, CRUD_ACTIONS.filter((action) => !isAgreementActionPaused(module, action) &&
    (CRUD_MODULES.includes(module) || action === 'view' || (action === 'delete' && !VIEW_ONLY_MODULES.includes(module)))),
]))

function storedPermission(module, actions) {
  if (CRUD_MODULES.includes(module)) return actions
  if (actions.includes('delete')) return 'manage'
  return actions.includes('view') ? 'view' : 'none'
}

export default function EmployeeRolesPanel({ roles, onClose, onSaved, onReload }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const modules = Object.keys(PERMISSION_MODULES).filter((module) => user?.processDebug !== false || !PROCESS_DEBUG_MODULES.includes(module))
  const [draft, setDraft] = useState(() => roles.find((role) => role.id === DEFAULT_ROLE_ID) ?? NEW_ROLE)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(null)
  const saving = useRef(false)
  const superAdmin = draft.id === SUPER_ADMIN.id
  const original = superAdmin ? SUPER_ADMIN : roles.find((role) => role.id === draft.id) ?? NEW_ROLE
  const dirty = draft.name?.trim() !== original.name || modules
    .some((module) => CRUD_ACTIONS.some((action) =>
      permissionActions(draft.permissions, module).includes(action) !== permissionActions(original.permissions, module).includes(action)))
  const changeDraft = (next) => {
    setDraft(next)
    setError('')
    setConflict(false)
  }
  const leave = (callback) => {
    if (saving.current || pending) return
    if (dirty) setPending(() => callback)
    else callback()
  }
  const close = () => leave(onClose)
  const persist = async (event) => {
    event.preventDefault()
    if (saving.current || superAdmin || !dirty || !draft.name?.trim() || conflict) return
    saving.current = true
    setBusy(true)
    setError('')
    setConflict(false)
    try {
      const permissions = Object.fromEntries(modules.map((module) => [
        module, storedPermission(module, permissionActions(draft.permissions, module)),
      ]))
      const values = { name: draft.name, permissions }
      const role = draft.id
        ? await accountApi.updateRole(draft.id, { ...values, version: draft.version })
        : await accountApi.createRole(values)
      onSaved(role)
      onClose()
    } catch (failure) {
      setError(failure.message)
      setConflict(failure.status === 412)
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  const reload = async () => {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    try {
      const latest = await onReload()
      changeDraft(latest.find((role) => role.id === draft.id) ?? NEW_ROLE)
    } catch (failure) {
      setError(failure.message)
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  const roleLabel = (role) => role.id === DEFAULT_ROLE_ID ? t('employee.employee') : role.name
  const setAllPermissions = (modules, checked) => {
    setDraft((current) => ({
      ...current,
      permissions: {
        ...current.permissions,
        ...Object.fromEntries(modules.map((module) => [
          module, storedPermission(module, checked
            ? [...new Set([...permissionActions(current.permissions, module), ...editableActions[module]])]
            : []),
        ])),
      },
    }))
  }
  const allSelected = modules.every((module) => {
    const selected = permissionActions(draft.permissions, module)
    return editableActions[module].every((action) => selected.includes(action))
  })
  const toggleAction = (module, action, checked) => {
    setDraft((current) => {
      const actions = permissionActions(current.permissions, module)
      const next = checked ? [...actions, action] : action === 'view' ? [] : actions.filter((value) => value !== action)
      return { ...current, permissions: { ...current.permissions, [module]: storedPermission(module, permissionActions({ [module]: next }, module)) } }
    })
  }

  return <SidePanel open title={t('roles.title')} icon={LockIcon} onRequestClose={close} actions={{
    onCancel: close,
    cancelLabel: t('form.close'),
    busy,
    save: superAdmin ? undefined : {
      form: 'employee-role-form', label: t('roles.save'), busyLabel: t('employee.saving'),
      disabled: !dirty || !draft.name?.trim() || conflict,
    },
  }}>
    <form id="employee-role-form" onSubmit={persist}>
      {error && <div className="form-summary" role="alert">
        {error}
        {conflict && <button className="btn" type="button" disabled={busy} onClick={reload}>{t('roles.reload')}</button>}
      </div>}
      <section className="form-section form-grid">
        <FormField id="employee-role-selector" label={t('employee.role')} value={draft.id} disabled={busy}
          onChange={(event) => {
            const id = event.target.value
            const next = id === SUPER_ADMIN.id ? SUPER_ADMIN : roles.find((role) => role.id === id)
            if (next) leave(() => changeDraft(next))
          }} action={<button type="button" className="form-field__action"
          aria-label={t('roles.add')} data-tooltip={t('roles.add')} disabled={busy || !draft.id}
          onClick={() => leave(() => changeDraft(NEW_ROLE))}><PlusIcon width={20} height={20} /></button>}>
          <option value="" disabled>{t('roles.add')}</option>
          <option value={SUPER_ADMIN.id}>{t('employee.superAdmin')}</option>
          {roles.map((role) => <option key={role.id} value={role.id}>{roleLabel(role)}</option>)}
        </FormField>
        {superAdmin ? <p className="form-section__note">{t('roles.superAdminFixed')}</p> : draft.id !== DEFAULT_ROLE_ID && (
          <FormField key={draft.id} id="employee-role-name" label={t('roles.name')} required maxLength={80} disabled={busy} autoFocus={!draft.id}
            value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
        )}
      </section>
      <section className="role-permissions" aria-labelledby="role-permissions-title">
        <div className="role-permissions__heading">
          <h3 id="role-permissions-title" className="role-permissions__title">{t('roles.permissions')}</h3>
          {!superAdmin && <button type="button" className="role-permissions__action"
            onClick={() => setAllPermissions(modules, !allSelected)} disabled={busy}>
            {t(allSelected ? 'roles.clearAll' : 'roles.selectAll')}
          </button>}
        </div>
        <table className="role-permissions__table" aria-labelledby="role-permissions-title">
          <colgroup>
            <col className={superAdmin ? 'role-permissions__module-column' : 'role-permissions__module-column role-permissions__module-column--editable'} />
            {!superAdmin && <col className="role-permissions__bulk-column" />}
            {CRUD_ACTIONS.map((action) => <col key={action} />)}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t('roles.module')}</th>
              {!superAdmin && <th scope="col" className="role-permissions__bulk-heading">{t('roles.selectAll')}</th>}
              {CRUD_ACTIONS.map((action) => <th key={action} scope="col" id={`role-action-${action}`}>{t(`roles.action.${action}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            {modules.map((module) => {
              const label = PERMISSION_MODULES[module]
              const permissions = permissionActions(draft.permissions, module)
              const labelId = `role-module-${module}`
              const hasCrud = CRUD_MODULES.includes(module)
              const allChecked = editableActions[module].every((action) => permissions.includes(action))
              const someChecked = editableActions[module].some((action) => permissions.includes(action))
              return <tr key={module}>
                <th scope="row" id={labelId}>{t(label)}</th>
                {!superAdmin && <td className="role-permissions__bulk-cell">
                    <label className="role-permissions__control" title={t(allChecked ? 'roles.clearAll' : 'roles.selectAll')}>
                      <input type="checkbox" checked={allChecked} disabled={busy}
                        ref={(input) => { if (input) input.indeterminate = someChecked && !allChecked }}
                        aria-label={t(allChecked ? 'roles.clearAll' : 'roles.selectAll')} aria-describedby={labelId}
                        onChange={(event) => setAllPermissions([module], event.target.checked)} />
                      <span aria-hidden="true"><CheckIcon width={14} height={14} /></span>
                    </label>
                </td>}
                {CRUD_ACTIONS.map((action) => <td key={action}>
                  {editableActions[module].includes(action) ? <label className="role-permissions__control">
                    <input type="checkbox" checked={permissions.includes(action)}
                      aria-labelledby={`${labelId} role-action-${action}`}
                      disabled={busy || superAdmin || (action !== 'view' && !permissions.includes('view')) ||
                        (hasCrud && action === 'delete' && !permissions.includes('edit'))}
                      onChange={(event) => toggleAction(module, action, event.target.checked)} />
                    <span aria-hidden="true"><CheckIcon width={14} height={14} /></span>
                  </label> : <span className="role-permissions__unavailable">—</span>}
                </td>)}
              </tr>
            })}
          </tbody>
        </table>
      </section>
      {!superAdmin && <p className="form-section__note">{t('roles.linkedPermissions')}</p>}
    </form>
    <ConfirmDialog open={Boolean(pending)} title={t('form.discard.title')} text={t('form.discard.text')}
      keepLabel={t('form.discard.keep')} confirmLabel={t('form.discard.confirm')}
      onKeep={() => setPending(null)} onConfirm={() => { setPending(null); pending?.() }} />
  </SidePanel>
}
