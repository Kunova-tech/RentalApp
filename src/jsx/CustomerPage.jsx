import { useCallback, useMemo, useState } from 'react'
import Pagination from '../components/Pagination'
import RowMenu from '../components/RowMenu'
import SearchBox from '../components/SearchBox'
import TableState from '../components/TableState'
import Toast from '../components/Toast'
import { FilterIcon, PlusIcon, SearchIcon, SortIcon, UsersIcon } from '../components/icons'
import { useLanguage } from '../js/context'
import { DEMO_CUSTOMERS } from '../js/demoCustomers'
import '../css/Table.css'
import '../css/CustomerPage.css'
import AddCustomerPanel from './AddCustomerPanel'

const PAGE_SIZE = 8

const TYPE_BADGE = { company: 'badge--blue', individual: 'badge--green' }
const STATUS_BADGE = {
  active: 'badge--green',
  overdue: 'badge--orange',
  inactive: 'badge--grey',
}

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

// Design only: search, sort and pages work on the demo list in the browser.
// Add customer opens the form panel; Filter and the row menu do nothing yet.
export default function CustomerPage() {
  const { t, lang } = useLanguage()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState({ key: 'name', dir: 1 })
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState('')
  const hideToast = useCallback(() => setToast(''), [])

  const customers = DEMO_CUSTOMERS

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return customers
      .filter((c) => !q || [c.name, c.id, c.phone, c.email].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => {
        const x = a[sort.key]
        const y = b[sort.key]
        const order = typeof x === 'number' ? x - y : String(x).localeCompare(String(y))
        return order * sort.dir
      })
  }, [customers, query, sort])

  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const rows = list.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const from = list.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0
  const to = Math.min(currentPage * PAGE_SIZE, list.length)

  const dateFormat = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })

  const search = (value) => {
    setQuery(value)
    setPage(1)
  }

  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }))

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
                <th className="col-p3">{t('customer.col.type')}</th>
                <th className="col-p3">{t('customer.col.contact')}</th>
                <SortHeader
                  col="rentals"
                  label={t('customer.col.rentals')}
                  sort={sort}
                  onSort={sortBy}
                  className="num col-p2"
                />
                <th className="status-col">{t('customer.col.status')}</th>
                <SortHeader
                  col="joined"
                  label={t('customer.col.joined')}
                  sort={sort}
                  onSort={sortBy}
                  className="col-p3"
                />
                <th className="menu-col">
                  <span className="visually-hidden">{t('table.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="customer-cell">
                      <span className={`customer-cell__avatar customer-cell__avatar--${c.type}`} aria-hidden="true">
                        {initials(c.name)}
                      </span>
                      <div className="customer-cell__text">
                        <div className="customer-cell__name">{c.name}</div>
                        <div className="sub">{c.id}</div>
                      </div>
                    </div>
                  </td>
                  <td className="col-p3">
                    <span className={`badge ${TYPE_BADGE[c.type]}`}>{t(`customer.type.${c.type}`)}</span>
                  </td>
                  <td className="col-p3">
                    <div>{c.phone}</div>
                    <div className="sub">{c.email}</div>
                  </td>
                  <td className="num col-p2">{c.rentals}</td>
                  <td>
                    <span className={`badge badge--dot ${STATUS_BADGE[c.status]}`}>
                      {t(`customer.status.${c.status}`)}
                    </span>
                  </td>
                  <td className="col-p3">{dateFormat.format(new Date(c.joined))}</td>
                  <td className="menu-col">
                    <RowMenu
                      label={t('table.moreActions', { name: c.name })}
                      items={[
                        { label: t('customer.menu.view') },
                        { label: t('customer.menu.edit') },
                        { label: t('customer.menu.newRental') },
                        { label: t('customer.menu.delete'), danger: true },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="data-footer">
          <span>{t('table.range', { from, to, total: list.length })}</span>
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
          <button type="button" className="btn">
            <FilterIcon width={18} height={18} />
            <span className="btn__label">{t('table.filter')}</span>
          </button>
          {/* Announced to screen readers when the search changes the count */}
          <span className="data-toolbar__count" role="status" aria-live="polite">
            {list.length === 1 ? t('customer.countOne') : t('customer.count', { count: list.length })}
          </span>
          {addButton}
        </div>

        {body}
      </section>

      {/* Outside the card: its blur effect would otherwise pin these to the card */}
      <AddCustomerPanel
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={(name) => {
          setAdding(false)
          setToast(t('addCustomer.saved', { name }))
        }}
      />
      <Toast message={toast} onDone={hideToast} />
    </>
  )
}
