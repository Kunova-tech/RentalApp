import { useCallback, useEffect, useMemo, useState } from 'react'
import DataTable from '../components/DataTable'
import FilterPill from '../components/FilterPill'
import { Clip } from '../components/TableCells'
import TableCard from '../components/TableCard'
import useActionColumn from '../components/useActionColumn'
import Toast from '../components/Toast'
import { MapPinIcon, TagIcon, UsersIcon } from '../components/icons'
import { useLanguage } from '../js/context'
import { displayNameOf, initials, withDerived } from '../js/customers'
import { DEMO_CUSTOMERS } from '../js/demoCustomers'
import { useTableState } from '../js/tableUtils'
import '../css/CustomerPage.css'
import AddCustomerPanel from './AddCustomerPanel'
import CustomerDetailsPanel from './CustomerDetailsPanel'

const SEARCH_FIELDS = ['name', 'id', 'phone', 'place', 'company', 'companyNo', 'rep', 'repPhone']
const FILTER_KEYS = ['type', 'state']
const TYPE_BADGE = { company: 'badge--blue', individual: 'badge--green' }
const TYPES = ['company', 'individual']

// Next free ID, e.g. C-1012 → C-1013
function nextId(list) {
  const max = Math.max(1000, ...list.map((c) => Number(c.id.replace(/\D/g, '')) || 0))
  return `C-${max + 1}`
}

// Design only: search, sort and pages work on the demo list in the browser.
// Customers added with the form appear in the list until the page is reloaded.
// The eye icon opens the customer details, the pencil opens them ready to edit; Delete does nothing yet.
export default function CustomerPage() {
  const { t } = useLanguage()
  const [customers, setCustomers] = useState(DEMO_CUSTOMERS)
  const [adding, setAdding] = useState(false)
  // The customer open in the side panel: { id, editing, opened } (opened makes each opening start fresh)
  const [viewing, setViewing] = useState(null)
  const [toast, setToast] = useState('')
  const [newId, setNewId] = useState('')
  const hideToast = useCallback(() => setToast(''), [])

  // The "just added" highlight fades after a few seconds
  useEffect(() => {
    if (!newId) return
    const timer = setTimeout(() => setNewId(''), 3000)
    return () => clearTimeout(timer)
  }, [newId])

  const all = useMemo(() => withDerived(customers), [customers])

  const table = useTableState({
    rows: all,
    searchFields: SEARCH_FIELDS,
    filterKeys: FILTER_KEYS,
    initialSort: { key: 'displayName', dir: 1 },
  })

  // Save an edited customer; the row flashes so the change is easy to spot
  const updateCustomer = (id, values) => {
    const updated = { ...customers.find((c) => c.id === id), ...values }
    setCustomers((list) => list.map((c) => (c.id === id ? updated : c)))
    setNewId(id)
    setToast(t('editCustomer.saved', { name: displayNameOf(updated) }))
  }

  const viewed = viewing && all.find((c) => c.id === viewing.id)

  // Add the new customer and jump to the page where it lands, highlighted
  const addCustomer = (values) => {
    const customer = { id: nextId(customers), ...values }
    const next = [...customers, customer]
    setCustomers(next)
    table.showRow(customer.id, withDerived(next))
    setNewId(customer.id)
    setAdding(false)
    setToast(t('addCustomer.saved', { name: displayNameOf(customer) }))
  }

  const columns = [
    {
      key: 'displayName',
      label: t('customer.col.customer'),
      sortable: true,
      render: (c) => (
        <div className="customer-cell">
          <span className={`customer-cell__avatar customer-cell__avatar--${c.type}`} aria-hidden="true">
            {initials(c.displayName)}
          </span>
          <div className="customer-cell__text">
            <div className="customer-cell__name" title={c.displayName}>
              {c.displayName}
            </div>
            {/* The company goes underneath, unless it is already the name */}
            {c.name && c.company && (
              <div className="sub" title={c.company}>
                {c.company}
              </div>
            )}
          </div>
        </div>
      ),
    },
    { key: 'phone', label: t('customer.col.phone'), className: 'phone-col' },
    { key: 'place', label: t('customer.col.location'), priority: 'p3', render: (c) => <Clip text={c.place} /> },
    {
      key: 'type',
      label: t('customer.col.type'),
      sortable: true,
      priority: 'p2',
      render: (c) => <span className={`badge ${TYPE_BADGE[c.type]}`}>{t(`customer.type.${c.type}`)}</span>,
    },
    { key: 'rep', label: t('customer.col.repName'), priority: 'wide', render: (c) => <Clip text={c.rep} /> },
    { key: 'repPhone', label: t('customer.col.repPhone'), priority: 'wide', className: 'phone-col' },
    useActionColumn((c) => c.displayName, {
      view: (c) => setViewing({ id: c.id, editing: false, opened: Date.now() }),
      edit: (c) => setViewing({ id: c.id, editing: true, opened: Date.now() }),
    }),
  ]

  return (
    <>
      <TableCard
        table={table}
        label={t('nav.customer')}
        search={{ placeholder: t('customer.search'), label: t('customer.searchLabel') }}
        filters={
          <>
            <FilterPill
              icon={TagIcon}
              label={t('customer.col.type')}
              {...table.filter('type', TYPES, (v) => t(`customer.type.${v}`))}
            />
            <FilterPill
              icon={MapPinIcon}
              label={t('customer.col.location')}
              {...table.filter('state', [...new Set(all.map((c) => c.state))].sort())}
            />
          </>
        }
        count={(n) => (n === 1 ? t('customer.countOne') : t('customer.count', { count: n }))}
        addLabel={t('customer.add')}
        onAdd={() => setAdding(true)}
        empty={{ icon: UsersIcon, title: t('customer.empty.title'), text: t('customer.empty.text') }}
        filterEmpty={{ title: t('filter.noResults.title'), text: t('filter.noResults.text') }}
      >
        <DataTable columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} highlightId={newId} />
      </TableCard>

      {/* Outside the card: its blur effect would otherwise pin these to the card */}
      <AddCustomerPanel open={adding} onClose={() => setAdding(false)} onSaved={addCustomer} />
      {viewed && (
        <CustomerDetailsPanel
          key={`${viewing.id}-${viewing.opened}`}
          customer={viewed}
          startEditing={viewing.editing}
          onClose={() => setViewing(null)}
          onSave={(values) => updateCustomer(viewing.id, values)}
        />
      )}
      <Toast message={toast} onDone={hideToast} />
    </>
  )
}
