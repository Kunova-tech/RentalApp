import { useCallback, useEffect, useMemo, useState } from 'react'
import PageSizeSelect from '../components/PageSizeSelect'
import Pagination from '../components/Pagination'
import RowActions from '../components/RowActions'
import SearchBox from '../components/SearchBox'
import TableState from '../components/TableState'
import Toast from '../components/Toast'
import FilterPill from '../components/FilterPill'
import {
  EyeIcon,
  FilterIcon,
  MapPinIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SortIcon,
  TagIcon,
  TrashIcon,
  UsersIcon,
} from '../components/icons'
import { useLanguage } from '../js/context'
import { DEMO_CUSTOMERS } from '../js/demoCustomers'
import '../css/Table.css'
import '../css/CustomerPage.css'
import AddCustomerPanel from './AddCustomerPanel'

// Rows per page: "-" (null) means nothing chosen yet, so the standard size is used
const PAGE_SIZES = [null, 10, 20, 50, 100]
const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_KEY = 'rentalapp.pageSize'

// The rows-per-page choice is remembered in this browser
function readPageSize() {
  try {
    const saved = Number(localStorage.getItem(PAGE_SIZE_KEY))
    return PAGE_SIZES.includes(saved) ? saved : null
  } catch {
    return null
  }
}
const SEARCH_FIELDS = ['name', 'id', 'phone', 'location', 'company', 'companyNo', 'rep', 'repPhone']
const TYPE_BADGE = { company: 'badge--blue', individual: 'badge--green' }

const TYPES = ['company', 'individual']

// Type is not typed in: a customer with a company name is a company, otherwise an individual
const typeOf = (c) => (c.company ? 'company' : 'individual')

// State used by the Location filter: the part after the last comma
// ("Shah Alam, Selangor" → "Selangor"), or the whole place ("Kuala Lumpur")
const stateOf = (c) => (c.location.includes(',') ? c.location.split(',').pop().trim() : c.location.trim())

const NO_FILTERS = { type: [], state: [] }

// First letters of the first two words, e.g. "Tan Wei Ming" → "TW"
function initials(name) {
  return name
    .split(/\s+/)
    .filter((word) => /^[A-Za-z]/.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

// A–Z (or Z–A) on one field; empty values always go to the bottom
function sortCustomers(list, { key, dir }) {
  return [...list].sort((a, b) => {
    const x = a[key] ?? ''
    const y = b[key] ?? ''
    if (!x || !y) return x ? -1 : y ? 1 : 0
    return x.localeCompare(y) * dir
  })
}

// Next free ID, e.g. C-1012 → C-1013
function nextId(list) {
  const max = Math.max(1000, ...list.map((c) => Number(c.id.replace(/\D/g, '')) || 0))
  return `C-${max + 1}`
}

// Header cell that can be clicked to sort; shows the arrow when it is the active column
function SortHeader({ col, label, sort, onSort, className = '' }) {
  return (
    <th className={className} aria-sort={sort.key === col ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      <button type="button" className="sort-btn" onClick={() => onSort(col)}>
        {label}
        <SortIcon />
      </button>
    </th>
  )
}

// Long text on one line, cut with "…"; the full text shows on hover
function Clip({ text }) {
  if (!text) return <span className="cell-empty">—</span>
  return (
    <div className="cell-clip" title={text}>
      {text}
    </div>
  )
}

// Design only: search, sort and pages work on the demo list in the browser.
// Customers added with the form appear in the list until the page is reloaded.
// The row action buttons do nothing yet.
export default function CustomerPage() {
  const { t } = useLanguage()
  const [customers, setCustomers] = useState(DEMO_CUSTOMERS)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [sort, setSort] = useState({ key: 'name', dir: 1 })
  const [page, setPage] = useState(1)
  const [pageSizeChoice, setPageSizeChoice] = useState(readPageSize)
  const pageSize = pageSizeChoice ?? DEFAULT_PAGE_SIZE
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState('')
  const [newId, setNewId] = useState('')
  const hideToast = useCallback(() => setToast(''), [])

  // The "just added" highlight fades after a few seconds
  useEffect(() => {
    if (!newId) return
    const timer = setTimeout(() => setNewId(''), 3000)
    return () => clearTimeout(timer)
  }, [newId])

  // Every customer with its worked-out type and state
  const all = useMemo(() => customers.map((c) => ({ ...c, type: typeOf(c), state: stateOf(c) })), [customers])

  // Does a customer pass the search and the filters? `skip` leaves one filter
  // out, so each option can show how many customers it would give.
  const passes = useCallback(
    (c, skip) => {
      const q = query.trim().toLowerCase()
      if (q && !SEARCH_FIELDS.some((f) => (c[f] ?? '').toLowerCase().includes(q))) return false
      return Object.entries(filters).every(([key, values]) => key === skip || !values.length || values.includes(c[key]))
    },
    [query, filters],
  )

  const list = useMemo(
    () =>
      sortCustomers(
        all.filter((c) => passes(c)),
        sort,
      ),
    [all, passes, sort],
  )

  const optionsFor = (key, values, labelOf) =>
    values.map((value) => ({
      value,
      label: labelOf(value),
      count: all.filter((c) => passes(c, key) && c[key] === value).length,
    }))
  const typeOptions = optionsFor('type', TYPES, (v) => t(`customer.type.${v}`))
  const stateOptions = optionsFor('state', [...new Set(all.map((c) => c.state))].sort(), (v) => v)
  const filtering = filters.type.length > 0 || filters.state.length > 0

  const setFilter = (key) => (values) => {
    setFilters((f) => ({ ...f, [key]: values }))
    setPage(1)
  }

  const pageCount = Math.max(1, Math.ceil(list.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const rows = list.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const from = list.length ? (currentPage - 1) * pageSize + 1 : 0
  const to = Math.min(currentPage * pageSize, list.length)

  const search = (value) => {
    setQuery(value)
    setPage(1)
  }

  const changePageSize = (size) => {
    setPageSizeChoice(size)
    setPage(1)
    try {
      if (size === null) localStorage.removeItem(PAGE_SIZE_KEY)
      else localStorage.setItem(PAGE_SIZE_KEY, String(size))
    } catch {
      // Storage can be blocked; the choice just won't be remembered.
    }
  }

  // "Showing {range} of {total}" with the numbers in bold
  const showing = t('table.showing')
    .split(/(\{range\}|\{total\})/)
    .map((part, i) =>
      part === '{range}' ? (
        <strong key={i}>
          {from}–{to}
        </strong>
      ) : part === '{total}' ? (
        <strong key={i}>{list.length}</strong>
      ) : (
        part
      ),
    )

  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }))

  // Add the new customer and jump to the page where it lands, highlighted
  const addCustomer = (values) => {
    const customer = { id: nextId(customers), ...values }
    const next = [...customers, customer]
    const sorted = sortCustomers(
      next.map((c) => ({ ...c, type: typeOf(c) })),
      sort,
    )
    const index = sorted.findIndex((c) => c.id === customer.id)
    setCustomers(next)
    setQuery('')
    setFilters(NO_FILTERS)
    setPage(Math.floor(index / pageSize) + 1)
    setNewId(customer.id)
    setAdding(false)
    setToast(t('addCustomer.saved', { name: customer.name }))
  }

  const addButton = (
    <button type="button" className="btn btn--primary" onClick={() => setAdding(true)}>
      <PlusIcon width={18} height={18} />
      <span className="btn__label">{t('customer.add')}</span>
    </button>
  )

  let body
  if (customers.length === 0) {
    body = (
      <TableState
        icon={UsersIcon}
        title={t('customer.empty.title')}
        text={t('customer.empty.text')}
        action={addButton}
      />
    )
  } else if (list.length === 0 && filtering) {
    body = (
      <TableState
        icon={FilterIcon}
        title={t('filter.noResults.title')}
        text={t('filter.noResults.text')}
        action={
          <button type="button" className="btn" onClick={() => setFilters(NO_FILTERS)}>
            {t('filter.clear')}
          </button>
        }
      />
    )
  } else if (list.length === 0) {
    body = (
      <TableState
        icon={SearchIcon}
        title={t('table.noResults.title', { term: query.trim() })}
        text={t('table.noResults.text')}
        action={
          <button type="button" className="btn" onClick={() => search('')}>
            {t('table.clearSearch')}
          </button>
        }
      />
    )
  } else {
    body = (
      <>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <SortHeader col="name" label={t('customer.col.customer')} sort={sort} onSort={sortBy} />
                <th className="phone-col">{t('customer.col.phone')}</th>
                <th className="col-p3">{t('customer.col.location')}</th>
                <SortHeader col="type" label={t('customer.col.type')} sort={sort} onSort={sortBy} className="col-p2" />
                <th className="col-wide">{t('customer.col.repName')}</th>
                <th className="col-wide">{t('customer.col.repPhone')}</th>
                <th className="action-col">{t('table.action')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className={c.id === newId ? 'is-new' : undefined}>
                  <td>
                    <div className="customer-cell">
                      <span className={`customer-cell__avatar customer-cell__avatar--${c.type}`} aria-hidden="true">
                        {initials(c.name)}
                      </span>
                      <div className="customer-cell__text">
                        <div className="customer-cell__name" title={c.name}>
                          {c.name}
                        </div>
                        {c.company && (
                          <div className="sub" title={c.company}>
                            {c.company}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="phone-col">{c.phone}</td>
                  <td className="col-p3">
                    <Clip text={c.location} />
                  </td>
                  <td className="col-p2">
                    <span className={`badge ${TYPE_BADGE[c.type]}`}>{t(`customer.type.${c.type}`)}</span>
                  </td>
                  <td className="col-wide">
                    <Clip text={c.rep} />
                  </td>
                  <td className="col-wide phone-col">{c.repPhone || <span className="cell-empty">—</span>}</td>
                  <td className="action-col">
                    <RowActions
                      label={c.name}
                      actions={[
                        { label: t('customer.menu.view'), icon: EyeIcon },
                        { label: t('customer.menu.edit'), icon: PencilIcon },
                        { label: t('customer.menu.delete'), icon: TrashIcon, danger: true },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="data-footer">
          <div className="data-footer__info">
            <span>{showing}</span>
            <span className="data-footer__divider" aria-hidden="true" />
            <PageSizeSelect
              value={pageSizeChoice}
              options={PAGE_SIZES}
              defaultSize={DEFAULT_PAGE_SIZE}
              onChange={changePageSize}
            />
          </div>
          <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} />
        </div>
      </>
    )
  }

  return (
    <>
      <section className="data-card" aria-label={t('nav.customer')}>
        <div className="data-toolbar">
          <SearchBox
            value={query}
            onChange={search}
            placeholder={t('customer.search')}
            label={t('customer.searchLabel')}
          />
          <div className="filter-group">
            <FilterPill
              icon={TagIcon}
              label={t('customer.col.type')}
              options={typeOptions}
              selected={filters.type}
              onChange={setFilter('type')}
            />
            <FilterPill
              icon={MapPinIcon}
              label={t('customer.col.location')}
              options={stateOptions}
              selected={filters.state}
              onChange={setFilter('state')}
            />
            {filtering && (
              <button type="button" className="link-btn" onClick={() => setFilters(NO_FILTERS)}>
                {t('filter.clear')}
              </button>
            )}
          </div>
          {/* Announced to screen readers when the search changes the count */}
          <span className="data-toolbar__count" role="status" aria-live="polite">
            {list.length === 1 ? t('customer.countOne') : t('customer.count', { count: list.length })}
          </span>
          {addButton}
        </div>

        {body}
      </section>

      {/* Outside the card: its blur effect would otherwise pin these to the card */}
      <AddCustomerPanel open={adding} onClose={() => setAdding(false)} onSaved={addCustomer} />
      <Toast message={toast} onDone={hideToast} />
    </>
  )
}
