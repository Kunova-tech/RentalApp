import { useCallback, useEffect, useMemo, useState } from 'react'
import BadgeToggle from '../components/BadgeToggle'
import FilterPill from '../components/FilterPill'
import RowActions from '../components/RowActions'
import SearchBox from '../components/SearchBox'
import { Clip, SortHeader } from '../components/TableCells'
import TableFooter from '../components/TableFooter'
import TableState from '../components/TableState'
import Toast from '../components/Toast'
import {
  BuildingIcon,
  EyeIcon,
  FilterIcon,
  MachineIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TagIcon,
  TrashIcon,
} from '../components/icons'
import { useLanguage } from '../js/context'
import { DEMO_MACHINES } from '../js/demoMachines'
import { paginate, sortRows, usePageSize } from '../js/tableUtils'
import '../css/Table.css'
import '../css/MachinePage.css'
import AddMachinePanel from './AddMachinePanel'

const SEARCH_FIELDS = ['unitNo', 'tesNo', 'supplier', 'typeLabel', 'brand', 'model']
const CONDITIONS = ['new', 'used']
const CONDITION_BADGE = { new: 'badge--green', used: 'badge--blue' }
const NO_FILTERS = { condition: [], supplier: [] }

// 18500 → "18,500.00"
const money = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Next free ID, e.g. M-1014 → M-1015
function nextId(list) {
  const max = Math.max(1000, ...list.map((m) => Number(m.id.replace(/\D/g, '')) || 0))
  return `M-${max + 1}`
}

// Design only: search, filters, sort and pages work on the demo list in the browser.
// Machines added with the form appear in the list until the page is reloaded.
// The row action buttons do nothing yet.
export default function MachinePage() {
  const { t } = useLanguage()
  const [machines, setMachines] = useState(DEMO_MACHINES)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [sort, setSort] = useState({ key: 'unitNo', dir: 1 })
  const [page, setPage] = useState(1)
  const [pageSizeChoice, pageSize, savePageSize] = usePageSize()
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

  // Every machine with its type name in the current language (for search and sort)
  const all = useMemo(() => machines.map((m) => ({ ...m, typeLabel: t(`machine.type.${m.type}`) })), [machines, t])

  // Does a machine pass the search and the filters? `skip` leaves one filter
  // out, so each option can show how many machines it would give.
  const passes = useCallback(
    (m, skip) => {
      const q = query.trim().toLowerCase()
      if (q && !SEARCH_FIELDS.some((f) => (m[f] ?? '').toLowerCase().includes(q))) return false
      return Object.entries(filters).every(([key, values]) => key === skip || !values.length || values.includes(m[key]))
    },
    [query, filters],
  )

  const list = useMemo(
    () =>
      sortRows(
        all.filter((m) => passes(m)),
        sort,
      ),
    [all, passes, sort],
  )

  const optionsFor = (key, values, labelOf) =>
    values.map((value) => ({
      value,
      label: labelOf(value),
      count: all.filter((m) => passes(m, key) && m[key] === value).length,
    }))
  const conditionOptions = optionsFor('condition', CONDITIONS, (v) => t(`machine.condition.${v}`))
  const supplierOptions = optionsFor('supplier', [...new Set(machines.map((m) => m.supplier))].sort(), (v) => v)
  const filtering = filters.condition.length > 0 || filters.supplier.length > 0

  const setFilter = (key) => (values) => {
    setFilters((f) => ({ ...f, [key]: values }))
    setPage(1)
  }

  const { rows, pageCount, currentPage, from, to } = paginate(list, page, pageSize)

  const search = (value) => {
    setQuery(value)
    setPage(1)
  }

  const changePageSize = (size) => {
    savePageSize(size)
    setPage(1)
  }

  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }))

  // Add the new machine and jump to the page where it lands, highlighted
  const addMachine = (values) => {
    const machine = { id: nextId(machines), ...values }
    const next = [...machines, machine]
    const sorted = sortRows(
      next.map((m) => ({ ...m, typeLabel: t(`machine.type.${m.type}`) })),
      sort,
    )
    const index = sorted.findIndex((m) => m.id === machine.id)
    setMachines(next)
    setQuery('')
    setFilters(NO_FILTERS)
    setPage(Math.floor(index / pageSize) + 1)
    setNewId(machine.id)
    setAdding(false)
    setToast(t('addMachine.saved', { unit: machine.unitNo }))
  }

  const conditionChoices = CONDITIONS.map((c) => ({
    value: c,
    label: t(`machine.condition.${c}`),
    badge: CONDITION_BADGE[c],
  }))

  // Condition is changed straight from the table; the toast confirms it
  const changeCondition = (machine, condition) => {
    setMachines((list) => list.map((m) => (m.id === machine.id ? { ...m, condition } : m)))
    setToast(t('machine.conditionChanged', { unit: machine.unitNo, condition: t(`machine.condition.${condition}`) }))
  }

  const addButton = (
    <button type="button" className="btn btn--primary" onClick={() => setAdding(true)}>
      <PlusIcon width={18} height={18} />
      <span className="btn__label">{t('machine.add')}</span>
    </button>
  )

  let body
  if (machines.length === 0) {
    body = (
      <TableState
        icon={MachineIcon}
        title={t('machine.empty.title')}
        text={t('machine.empty.text')}
        action={addButton}
      />
    )
  } else if (list.length === 0 && filtering) {
    body = (
      <TableState
        icon={FilterIcon}
        title={t('machine.filterEmpty.title')}
        text={t('machine.filterEmpty.text')}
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
          <table className="data-table machine-table">
            <thead>
              <tr>
                <SortHeader col="unitNo" label={t('machine.col.unitNo')} sort={sort} onSort={sortBy} />
                <SortHeader
                  col="tesNo"
                  label={t('machine.col.tesNo')}
                  sort={sort}
                  onSort={sortBy}
                  className="col-wide"
                />
                <SortHeader col="supplier" label={t('machine.col.supplier')} sort={sort} onSort={sortBy} />
                <th className="col-p2">{t('machine.col.condition')}</th>
                <SortHeader
                  col="typeLabel"
                  label={t('machine.col.type')}
                  sort={sort}
                  onSort={sortBy}
                  className="col-wide"
                />
                <SortHeader col="brand" label={t('machine.col.brand')} sort={sort} onSort={sortBy} className="col-p3" />
                <SortHeader col="model" label={t('machine.col.model')} sort={sort} onSort={sortBy} className="col-p3" />
                <SortHeader
                  col="cost"
                  label={t('machine.col.cost')}
                  sort={sort}
                  onSort={sortBy}
                  className="num col-p2"
                />
                <th className="action-col">{t('table.action')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className={m.id === newId ? 'is-new' : undefined}>
                  <td className="code-cell machine-unit">{m.unitNo}</td>
                  <td className="col-wide code-cell">{m.tesNo || <span className="cell-empty">—</span>}</td>
                  <td className="machine-supplier">
                    <Clip text={m.supplier} />
                  </td>
                  <td className="col-p2">
                    <BadgeToggle
                      value={m.condition}
                      options={conditionChoices}
                      label={t('machine.conditionOf', { unit: m.unitNo })}
                      switchTo={(next) => t('machine.switchTo', { condition: next })}
                      onChange={(condition) => changeCondition(m, condition)}
                    />
                  </td>
                  <td className="col-wide">
                    <Clip text={m.typeLabel} />
                  </td>
                  <td className="col-p3">
                    <Clip text={m.brand} />
                  </td>
                  <td className="col-p3">
                    <Clip text={m.model} />
                  </td>
                  <td className="num col-p2">{money.format(m.cost)}</td>
                  <td className="action-col">
                    <RowActions
                      label={m.unitNo}
                      actions={[
                        { label: t('row.view'), icon: EyeIcon },
                        { label: t('row.edit'), icon: PencilIcon },
                        { label: t('row.delete'), icon: TrashIcon, danger: true },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <TableFooter
          from={from}
          to={to}
          total={list.length}
          page={currentPage}
          pageCount={pageCount}
          onPageChange={setPage}
          pageSizeChoice={pageSizeChoice}
          onPageSizeChange={changePageSize}
        />
      </>
    )
  }

  return (
    <>
      <section className="data-card" aria-label={t('nav.machine')}>
        <div className="data-toolbar">
          <SearchBox
            value={query}
            onChange={search}
            placeholder={t('machine.search')}
            label={t('machine.searchLabel')}
          />
          <div className="filter-group">
            <FilterPill
              icon={TagIcon}
              label={t('machine.col.condition')}
              options={conditionOptions}
              selected={filters.condition}
              onChange={setFilter('condition')}
            />
            <FilterPill
              icon={BuildingIcon}
              label={t('machine.col.supplier')}
              options={supplierOptions}
              selected={filters.supplier}
              onChange={setFilter('supplier')}
            />
            {filtering && (
              <button type="button" className="link-btn" onClick={() => setFilters(NO_FILTERS)}>
                {t('filter.clear')}
              </button>
            )}
          </div>
          {/* Announced to screen readers when the search changes the count */}
          <span className="data-toolbar__count" role="status" aria-live="polite">
            {list.length === 1 ? t('machine.countOne') : t('machine.count', { count: list.length })}
          </span>
          {addButton}
        </div>

        {body}
      </section>

      {/* Outside the card: its blur effect would otherwise pin these to the card */}
      <AddMachinePanel open={adding} machines={machines} onClose={() => setAdding(false)} onSaved={addMachine} />
      <Toast message={toast} onDone={hideToast} />
    </>
  )
}
