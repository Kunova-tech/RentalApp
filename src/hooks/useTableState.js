import { useCallback, useMemo, useState } from 'react'

export const DEFAULT_PAGE_SIZE = 10
export const PAGE_SIZES = [DEFAULT_PAGE_SIZE, 20, 50, 100]

const isEmpty = (v) => v === undefined || v === null || v === ''

// Sort on one field: numbers low–high, text A–Z (dir -1 reverses).
// Empty values always go to the bottom.
export function sortRows(list, { key, dir }) {
  return [...list].sort((a, b) => {
    const x = a[key]
    const y = b[key]
    if (isEmpty(x) || isEmpty(y)) return isEmpty(x) ? (isEmpty(y) ? 0 : 1) : -1
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir
    return String(x).localeCompare(String(y), undefined, { numeric: true }) * dir
  })
}

// One page of a list, plus the numbers the footer needs
export function paginate(list, page, pageSize) {
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  return {
    rows: list.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    pageCount,
    currentPage,
    from: list.length ? (currentPage - 1) * pageSize + 1 : 0,
    to: Math.min(currentPage * pageSize, list.length),
  }
}

const emptyFilters = (keys) => Object.fromEntries(keys.map((k) => [k, []]))
const matchesFilter = (value, selected) => Array.isArray(value)
  ? value.some((entry) => selected.includes(entry)) : selected.includes(value)

// Everything a list page needs to drive its table: search, filters, sort and pages.
// rows:         the full list (with any worked-out fields already added)
// searchFields: fields the search box looks in (a constant list, defined outside the page)
// filterKeys:   fields that have a filter pill
// initialFilters: selected filters when the table opens
// initialSort:  e.g. { key: 'name', dir: 1 }
// Pass the result straight to <TableCard table={...}>.
export function useTableState({ rows, searchFields, filterKeys = [], initialFilters, initialSort, state, onStateChange }) {
  const [localState, setLocalState] = useState(() => ({
    query: '', filters: { ...emptyFilters(filterKeys), ...initialFilters },
    sort: initialSort, page: 1, pageSize: DEFAULT_PAGE_SIZE,
  }))
  const { query, filters, sort, page, pageSize } = state ?? localState
  const update = (changes) => {
    if (onStateChange) onStateChange(changes)
    else setLocalState((current) => ({ ...current, ...changes }))
  }

  // Does a row pass the search and the filters? `skip` leaves one filter out,
  // so each filter option can show how many rows it would give.
  const passes = useCallback(
    (row, skip) => {
      const q = query.trim().toLowerCase()
      if (
        q &&
        !searchFields.some((f) =>
          String(row[f] ?? '')
            .toLowerCase()
            .includes(q),
        )
      )
        return false
      return Object.entries(filters).every(
        ([key, values]) => key === skip || !values.length || matchesFilter(row[key], values),
      )
    },
    [query, filters, searchFields],
  )

  const list = useMemo(
    () =>
      sortRows(
        rows.filter((r) => passes(r)),
        sort,
      ),
    [rows, passes, sort],
  )
  const filtering = Object.values(filters).some((values) => values.length > 0)

  const defaultFilters = () => ({ ...emptyFilters(Object.keys(filters)), ...initialFilters })

  return {
    total: rows.length,
    list,
    query,
    search: (value) => update({ query: value, page: 1 }),
    filters,
    filtering,
    clearFilters: () => update({ filters: emptyFilters(Object.keys(filters)), page: 1 }),
    resetFilters: () => update({ filters: defaultFilters(), page: 1 }),
    // Props for one <FilterPill>: its options (with counts), the choice and the change handler
    filter: (key, values, labelOf = (v) => v) => ({
      options: values.map((value) => ({
        value,
        label: labelOf(value),
        count: rows.filter((r) => passes(r, key) && matchesFilter(r[key], [value])).length,
      })),
      selected: filters[key],
      onChange: (selected) => update({ filters: { ...filters, [key]: selected }, page: 1 }),
    }),
    sort,
    sortBy: (key) => update({ sort: { key, dir: sort.key === key ? -sort.dir : 1 } }),
    ...paginate(list, page, pageSize),
    setPage: (page) => update({ page }),
    pageSize,
    changePageSize: (pageSize) => update({ pageSize, page: 1 }),
    // After adding a row: restore default filters and go to the page where it lands.
    // nextRows is the full list including the new row.
    showRow: (id, nextRows) => {
      const visible = nextRows.filter((row) => Object.entries(initialFilters ?? {}).every(
        ([key, values]) => !values.length || matchesFilter(row[key], values),
      ))
      const index = sortRows(visible, sort).findIndex((r) => r.id === id)
      update({ query: '', filters: defaultFilters(), page: Math.floor(Math.max(index, 0) / pageSize) + 1 })
    },
  }
}
