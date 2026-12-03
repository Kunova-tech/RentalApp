import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router'
import { accountApi } from '../../api/accountApi'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTableState } from '../../hooks/useTableState'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import { Clip } from '../../components/TableCells'
import HoverTip from '../../components/HoverTip'
import { EyeIcon, LockIcon, PencilIcon, TrashIcon, UsersIcon } from '../../components/icons'
import RowActions from '../../components/RowActions'
import Toast from '../../components/Toast'
import StatusToggle from '../../components/StatusToggle'
import StatusFilter from '../../components/StatusFilter'
import AddEmployeePanel from './AddEmployeePanel'
import EmployeeDetailsPanel from './EmployeeDetailsPanel'
import EmployeeRolesPanel from './EmployeeRolesPanel'
import ConfirmDialog from '../../components/ConfirmDialog'
import { DEFAULT_ROLE_ID } from '../../utils/permissions'
import '../../styles/Form.css'

const SEARCH_FIELDS = ['name', 'username']
export default function EmployeePage() {
  const { user, setUser } = useAuth()
  const { t, lang } = useLanguage()
  // Created at: the date in the list, the time when the date is hovered (as on the Customer page)
  const [dateFormatter, timeFormatter] = useMemo(() => {
    const locale = lang === 'zh' ? 'zh-MY' : 'en-MY'
    return [
      new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit' }),
      new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }),
    ]
  }, [lang])
  const [employees, setEmployees] = useState([])
  const [roles, setRoles] = useState(null)
  const [managingRoles, setManagingRoles] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null)
  const [viewing, setViewing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [statusBusyId, setStatusBusyId] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const removing = useRef(false)
  const [toast, setToast] = useState('')
  useEffect(() => {
    if (user?.role !== 'super_admin') return
    let active = true
    // Let StrictMode finish its initial cleanup before starting the request.
    const timer = setTimeout(() => {
      Promise.all([accountApi.list(), accountApi.roles()])
        .then(([rows, assignedRoles]) => { if (active) { setEmployees(rows); setRoles(assignedRoles) } })
        .catch((e) => { if (active) setError(e.message) })
        .finally(() => { if (active) setLoading(false) })
    }, 0)
    return () => { clearTimeout(timer); active = false }
  }, [reload, user?.id, user?.role])
  const loadRoles = async () => {
    const latest = await accountApi.roles()
    setRoles(latest)
    return latest
  }
  const roleLabel = (row) => {
    if (row.role === 'super_admin') return t('employee.superAdmin')
    if (!row.roleId || row.roleId === DEFAULT_ROLE_ID) return t('employee.employee')
    return roles?.find((role) => role.id === row.roleId)?.name ?? row.roleId
  }
  const table = useTableState({ rows: employees, searchFields: SEARCH_FIELDS,
    initialFilters: { status: ['enable'] }, initialSort: { key: 'createdAt', dir: -1 } })
  const removeEmployee = async () => {
    if (!deleting || removing.current) return
    removing.current = true
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await accountApi.remove(deleting.id)
      setEmployees((rows) => rows.filter((row) => row.id !== deleting.id))
      setDeleting(null)
      setToast(t('employee.deleted'))
    } catch (failure) { setDeleteError(failure.message) }
    finally { removing.current = false; setDeleteBusy(false) }
  }
  const changeStatus = async (row, status) => {
    if (removing.current || row.role !== 'employee') return
    removing.current = true
    setStatusBusyId(row.id)
    try {
      const updated = await accountApi.status(row.id, status)
      setEmployees((list) => list.map((item) => item.id === row.id ? updated : item))
      if (status === 'disable') {
        if (viewing === row.id) setViewing(null)
        if (editing?.id === row.id) setEditing(null)
      }
      setToast(t('status.saved'))
    } catch {
      setToast(t('status.error'))
    } finally {
      removing.current = false
      setStatusBusyId('')
    }
  }
  if (user?.role !== 'super_admin') return <Navigate to="/customer" replace />
  const columns = [
    { key: 'name', label: t('employee.name'), sortable: true, render: (row) => <Clip text={row.name} /> },
    { key: 'username', label: t('login.username'), sortable: true, className: 'keep-case', render: (row) => <Clip text={row.username} /> },
    { key: 'role', label: t('employee.role'), render: (row) => <Clip text={roleLabel(row)} /> },
    { key: 'createdAt', label: t('customer.col.createdAt'), sortable: true, priority: 'p2', render: (row) => {
      const date = new Date(row.createdAt)
      if (!row.createdAt || Number.isNaN(date.getTime())) return <Clip text="" />
      return <HoverTip tip={timeFormatter.format(date)}><time dateTime={row.createdAt}>{dateFormatter.format(date)}</time></HoverTip>
    } },
    { key: 'status', label: t('status.label'), sortable: true, render: (row) => row.role === 'super_admin'
      ? <span className="badge badge--dot badge--green">{t('status.enable')}</span>
      : <StatusToggle value={row.status} label={row.name} disabled={Boolean(statusBusyId) || deleteBusy}
        onChange={(status) => changeStatus(row, status)} /> },
    { key: 'action', label: t('table.action'), className: 'action-col', render: (row) => <RowActions label={row.name} actions={[
      { label: t('row.view'), icon: EyeIcon, onClick: () => setViewing(row.id) },
      ...(row.role !== 'super_admin' || row.id === user.id ? [{ label: t('row.edit'), icon: PencilIcon, onClick: () => setEditing(row) }] : []),
      ...(row.role === 'employee' ? [{ label: t('row.delete'), icon: TrashIcon, danger: true, onClick: () => { setDeleteError(''); setDeleting(row) } }] : []),
    ].filter((action) => row.status === 'disable' ? action.danger : !action.danger)} /> },
  ]
  return <>
    <TableCard table={table} label={t('nav.employee')} loading={loading} loadingText={t('employee.loading')} loadError={error} onRetry={() => { setLoading(true); setError(''); setReload((n) => n + 1) }}
      search={{ placeholder: t('employee.search'), label: t('employee.search') }} count={(count) => t('employee.count', { count })} addLabel={t('employee.add')} onAdd={() => setAdding(true)}
      filters={<StatusFilter table={table} />}
      toolbarActions={<button className="btn" type="button" disabled={!roles || loading || Boolean(error)} onClick={() => setManagingRoles(true)}>
        <LockIcon width={18} height={18} />{t('roles.title')}
      </button>}
      empty={{ icon: UsersIcon, title: t('employee.empty'), text: t('employee.accessNote') }} filterEmpty={{ title: t('employee.empty') }}>
      <DataTable columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} />
    </TableCard>
    {managingRoles && <EmployeeRolesPanel roles={roles} onClose={() => setManagingRoles(false)} onReload={loadRoles}
      onSaved={(role) => {
        setRoles((current) => current.some((item) => item.id === role.id)
          ? current.map((item) => item.id === role.id ? role : item) : [...current, role])
        setToast(t('roles.saved'))
      }} />}
    {adding && <AddEmployeePanel roles={roles} onClose={() => setAdding(false)} onSaved={(row) => { setEmployees((rows) => [row, ...rows]); setAdding(false); table.search(''); table.resetFilters(); setToast(t('employee.saved')) }} />}
    {editing && <AddEmployeePanel key={editing.id} employee={editing} roles={roles} onClose={() => setEditing(null)} onSaved={(row, { passwordChanged }) => {
      setEmployees((rows) => rows.map((item) => item.id === row.id ? row : item))
      setEditing(null)
      if (row.id === user.id) setUser(passwordChanged ? null : row)
      setToast(t('employee.updated'))
    }} />}
    {viewing && <EmployeeDetailsPanel key={viewing} employeeId={viewing} roleLabel={roleLabel} onClose={() => setViewing(null)} onEdit={(row) => { setViewing(null); setEditing(row) }} />}
    <ConfirmDialog open={Boolean(deleting)} title={t('employee.deleteTitle')} text={t('employee.deleteText')} icon={TrashIcon} confirmIcon={TrashIcon} keepLabel={t('form.cancel')} confirmLabel={t(deleteBusy ? 'employee.saving' : 'row.delete')} busy={deleteBusy} onKeep={() => { if (!removing.current) setDeleting(null) }} onConfirm={removeEmployee}>
      {deleting && <><strong>{deleting.name}</strong><p>{deleting.username}</p>{deleteError && <p role="alert">{deleteError}</p>}</>}
    </ConfirmDialog>
    <Toast message={toast} onDone={() => setToast('')} />
  </>
}
