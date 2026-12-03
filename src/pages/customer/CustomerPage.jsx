import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ConfirmDialog from '../../components/ConfirmDialog'
import DataTable from '../../components/DataTable'
import FilterPill from '../../components/FilterPill'
import { Clip } from '../../components/TableCells'
import HoverTip from '../../components/HoverTip'
import TableCard from '../../components/TableCard'
import useActionColumn from '../../hooks/useActionColumn'
import Toast from '../../components/Toast'
import StatusToggle from '../../components/StatusToggle'
import StatusFilter from '../../components/StatusFilter'
import { MapPinIcon, TrashIcon, UsersIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { canAccess } from '../../utils/permissions'
import { displayNameOf, initials, withDerived } from '../../utils/customers'
import { customerApi } from '../../api/customerApi'
import { useTableState } from '../../hooks/useTableState'
import '../../styles/CustomerPage.css'
import AddCustomerPanel from './AddCustomerPanel'
import CustomerDetailsPanel from './CustomerDetailsPanel'

const SEARCH_FIELDS = ['name', 'id', 'phone', 'place', 'company', 'companyNo', 'rep', 'repPhone', 'companyLocation', 'location']
const FILTER_KEYS = ['state']

export default function CustomerPage() {
  const { t, lang } = useLanguage()
  const { user } = useAuth()
  const canCreate = canAccess(user, 'company', 'create')
  const canEdit = canAccess(user, 'company', 'edit')
  const canDelete = canAccess(user, 'company', 'delete')
  // Created at: the date in the list, the time when the date is hovered
  const [dateFormatter, timeFormatter] = useMemo(() => {
    const locale = lang === 'zh' ? 'zh-MY' : 'en-MY'
    return [
      new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit' }),
      new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }),
    ]
  }, [lang])
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reload, setReload] = useState(0)
  const [deletingBusy, setDeletingBusy] = useState(false)
  const [statusBusyId, setStatusBusyId] = useState('')
  const mutation = useRef(false)
  const [adding, setAdding] = useState(false)
  // The customer open in the side panel: { id, editing, opened } (opened makes each opening start fresh)
  const [viewing, setViewing] = useState(null)
  const [deleting, setDeleting] = useState(null) // customer the delete box is asking about
  const [toast, setToast] = useState('')
  const [undo, setUndo] = useState(null) // { customer, index } of the last delete, while Undo is offered
  const [newId, setNewId] = useState('')
  const focusName = useRef('') // row whose action button gets the focus after the next render
  const hideToast = useCallback(() => {
    if (mutation.current) return
    setToast('')
    setUndo(null)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    // Let StrictMode finish its initial cleanup before starting the request.
    const timer = setTimeout(() => {
      customerApi.list(controller.signal)
        .then((list) => { if (!controller.signal.aborted) setCustomers(list) })
        .catch(() => { if (!controller.signal.aborted) setLoadError(true) })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [reload])

  // The "just added" highlight fades after a few seconds
  useEffect(() => {
    if (!newId) return
    const timer = setTimeout(() => setNewId(''), 3000)
    return () => clearTimeout(timer)
  }, [newId])

  const all = useMemo(() => withDerived(customers), [customers])

  // After deleting, undoing or cancelling, the focus goes to a sensible row
  // (its bin, or its ⋯ menu on smaller screens) instead of getting lost
  useEffect(() => {
    if (!focusName.current) return
    const name = focusName.current
    focusName.current = ''
    const target = [...document.querySelectorAll('[aria-label]')].find((element) =>
      element.getAttribute('aria-label') === `${t('row.delete')} - ${name}` ||
      element.getAttribute('aria-label') === t('table.moreActions', { name }))
    target?.focus()
  })

  const table = useTableState({
    rows: all,
    searchFields: SEARCH_FIELDS,
    filterKeys: FILTER_KEYS,
    initialFilters: { status: ['enable'] },
    initialSort: { key: 'displayName', dir: 1 },
  })

  // Save an edited customer; the row flashes so the change is easy to spot
  const updateCustomer = async (id, values) => {
    const updated = await customerApi.update(id, values)
    setCustomers((list) => list.map((c) => (c.id === id ? updated : c)))
    setUndo(null)
    setNewId(id)
    setToast(t('editCustomer.saved', { name: displayNameOf(updated) }))
  }

  const viewed = viewing && all.find((c) => c.id === viewing.id)

  const changeStatus = async (row, status) => {
    if (mutation.current) return
    mutation.current = true
    setStatusBusyId(row.id)
    try {
      const updated = await customerApi.status(row.id, status)
      setCustomers((list) => list.map((item) => item.id === row.id ? updated : item))
      if (status === 'disable' && viewing?.id === row.id) setViewing(null)
      setUndo(null)
      setToast(t('status.saved'))
    } catch {
      setToast(t('status.error'))
    } finally {
      mutation.current = false
      setStatusBusyId('')
    }
  }

  // Keep the existing Undo interaction backed by persistent soft deletion.
  const deleteCustomer = async (row) => {
    if (mutation.current) return
    mutation.current = true
    setDeletingBusy(true)
    const index = customers.findIndex((c) => c.id === row.id)
    const pos = table.rows.findIndex((r) => r.id === row.id)
    const neighbour = table.rows[pos + 1] ?? table.rows[pos - 1]
    try {
      await customerApi.remove(row.id)
      setCustomers((list) => list.filter((c) => c.id !== row.id))
      setDeleting(null)
      setUndo({ customer: customers[index], index })
      setToast(t('deleteCustomer.done', { name: row.displayName }))
      focusName.current = neighbour?.displayName ?? ''
      if (viewing?.id === row.id) setViewing(null)
    } catch {
      setUndo(null)
      setToast(t('customer.error.delete'))
    } finally {
      mutation.current = false
      setDeletingBusy(false)
    }
  }

  const undoDelete = async () => {
    if (!undo || mutation.current) return
    mutation.current = true
    const { customer, index } = undo
    const name = displayNameOf(customer)
    try {
      const restored = await customerApi.restore(customer.id)
      setCustomers((list) => [...list.slice(0, index), restored, ...list.slice(index)])
      setUndo(null)
      setNewId(restored.id)
      setToast(t('deleteCustomer.restored', { name }))
      focusName.current = name
    } catch {
      setToast(t('customer.error.restore'))
    } finally {
      mutation.current = false
    }
  }

  const addCustomer = async (values) => {
    const customer = await customerApi.create(values)
    const next = [...customers, customer]
    setCustomers((list) => [...list, customer])
    setUndo(null)
    table.showRow(customer.id, withDerived(next))
    setNewId(customer.id)
    setAdding(false)
    setToast(t('addCustomer.saved', { name: displayNameOf(customer) }))
  }

  const columns = [
    {
      key: 'company',
      label: t('customer.col.company'),
      sortable: true,
      render: (c) => c.company ? (
        <div className="customer-cell">
          <span className="customer-cell__avatar" aria-hidden="true">{initials(c.company)}</span>
          <div className="customer-cell__text">
            <div className="customer-cell__name" title={c.company}>{c.company}</div>
          </div>
        </div>
      ) : <Clip text="" />,
    },
    { key: 'companyLocation', label: t('customer.col.companyAddress'), priority: 'p3', className: 'customer-address-col', render: (c) => <Clip text={c.companyLocation} /> },
    { key: 'rep', label: t('field.repGroup'), priority: 'p2', render: (c) => <Clip text={c.rep} /> },
    { key: 'repPhone', label: t('customer.col.phone'), priority: 'p2', className: 'phone-col', render: (c) => <Clip text={c.repPhone} /> },
    {
      key: 'createdAt', label: t('customer.col.createdAt'), sortable: true, priority: 'p2', className: 'customer-created-col',
      render: (c) => c.createdAt && !Number.isNaN(Date.parse(c.createdAt))
        ? <HoverTip tip={timeFormatter.format(new Date(c.createdAt))}><time dateTime={c.createdAt}>{dateFormatter.format(new Date(c.createdAt))}</time></HoverTip>
        : <Clip text="" />,
    },
    /* Customer Details columns
    {
      key: 'name', label: t('customer.col.customer'), sortable: true,
      render: (c) => <Clip text={c.name} />,
    },
    { key: 'phone', label: t('customer.col.phone'), priority: 'p2', className: 'phone-col' },
    { key: 'location', label: t('customer.col.customerLocation'), priority: 'wide', render: (c) => <Clip text={c.location} /> },
    */
    { key: 'status', label: t('status.label'), sortable: true, render: (c) => <StatusToggle value={c.status} label={c.displayName}
      disabled={Boolean(statusBusyId) || deletingBusy} onChange={canEdit ? (status) => changeStatus(c, status) : undefined} /> },
    useActionColumn((c) => c.displayName, {
      view: (c) => setViewing({ id: c.id, editing: false, opened: Date.now() }),
      edit: canEdit ? (c) => setViewing({ id: c.id, editing: true, opened: Date.now() }) : undefined,
      remove: canDelete ? setDeleting : undefined,
    }),
  ]

  return (
    <>
      <TableCard
        table={table}
        loading={loading}
        loadError={loadError ? t('customer.error.load') : ''}
        onRetry={() => {
          setLoading(true)
          setLoadError(false)
          setReload((n) => n + 1)
        }}
        label={t('nav.customer')}
        search={{ placeholder: t('customer.search'), label: t('customer.searchLabel') }}
        filters={
          <>
            <StatusFilter table={table} />
            <FilterPill
              icon={MapPinIcon}
              label={t('customer.col.location')}
              {...table.filter('state', [...new Set(all.map((c) => c.state))].sort())}
            />
          </>
        }
        count={(n) => (n === 1 ? t('customer.countOne') : t('customer.count', { count: n }))}
        addLabel={canCreate ? t('customer.add') : undefined}
        onAdd={() => setAdding(true)}
        empty={{ icon: UsersIcon, title: t('customer.empty.title'), text: t('customer.empty.text') }}
        filterEmpty={{ title: t('filter.noResults.title'), text: t('filter.noResults.text') }}
      >
        <DataTable columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} highlightId={newId} />
      </TableCard>

      {/* Outside the card: its blur effect would otherwise pin these to the card */}
      <AddCustomerPanel open={canCreate && adding} onClose={() => setAdding(false)} onSaved={addCustomer} />
      {viewed && (
        <CustomerDetailsPanel
          key={`${viewing.id}-${viewing.opened}-${canEdit}`}
          customer={viewed}
          startEditing={canEdit && viewing.editing}
          onClose={() => setViewing(null)}
          onSave={canEdit ? (values) => updateCustomer(viewing.id, values) : undefined}
        />
      )}
      <ConfirmDialog
        open={canDelete && Boolean(deleting)}
        icon={TrashIcon}
        confirmIcon={TrashIcon}
        title={t('deleteCustomer.title')}
        text={t('deleteCustomer.text')}
        keepLabel={t('form.cancel')}
        confirmLabel={deletingBusy ? t('customer.deleting') : t('deleteCustomer.confirm')}
        busy={deletingBusy}
        onKeep={() => {
          focusName.current = deleting.displayName
          setDeleting(null)
        }}
        onConfirm={() => deleteCustomer(deleting)}
      >
        {deleting && (
          <div className="customer-cell">
            <span className="customer-cell__avatar" aria-hidden="true">
              {initials(deleting.displayName)}
            </span>
            <div className="customer-cell__text">
              <div className="customer-cell__name">{deleting.displayName}</div>
              <div className="sub">{deleting.company ? deleting.companyNo || deleting.name || deleting.place : deleting.place}</div>
            </div>
          </div>
        )}
      </ConfirmDialog>
      <Toast
        message={toast}
        onDone={hideToast}
        action={canDelete && undo ? { label: t('toast.undo'), onClick: undoDelete } : undefined}
      />
    </>
  )
}
