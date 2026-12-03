import { useCallback, useMemo, useState } from 'react'

// Rows per page: "-" (null) means nothing chosen yet, so the standard size is used
export const PAGE_SIZES = [null, 10, 20, 50, 100]
export const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_KEY = 'rentalapp.pageSize'

// The rows-per-page choice is remembered in this browser, shared by every table
function readPageSize() {
  try {
    const saved = Number(localStorage.getItem(PAGE_SIZE_KEY))
    return PAGE_SIZES.includes(saved) ? saved : null
  } catch {
    return null
  }
}

// [choice, pageSize, setChoice]: choice is what the menu shows ("-" = null),
// pageSize is the number of rows actually used
export function usePageSize() {
  const [choice, setChoice] = useState(readPageSize)
  const save = (size) => {
    setChoice(size)
    try {
      if (size === null) localStorage.removeItem(PAGE_SIZE_KEY)
      else localStorage.setItem(PAGE_SIZE_KEY, String(size))
    } catch {
      // Storage can be blocked; the choice just won't be remembered.
    }
  }
  return [choice, choice ?? DEFAULT_PAGE_SIZE, save]
}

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

// Everything a list page needs to drive its table: search, filters, sort and pages.
// rows:         the full list (with any worked-out fields already added)
// searchFields: fields the search box looks in (a constant list, defined outside the page)
// filterKeys:   fields that have a filter pill
// initialFilters: selected filters when the table opens
// initialSort:  e.g. { key: 'name', dir: 1 }
// Pass the result straight to <TableCard table={...}>.
export function useTableState({ rows, searchFields, filterKeys = [], initialFilters, initialSort }) {
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(() => ({ ...emptyFilters(filterKeys), ...initialFilters }))
  const [sort, setSort] = useState(initialSort)
  const [page, setPage] = useState(1)
  const [pageSizeChoice, pageSize, savePageSize] = usePageSize()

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
        ([key, values]) => key === skip || !values.length || values.includes(row[key]),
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

  const search = (value) => {
    setQuery(value)
    setPage(1)
  }

  const clearFilters = () => {
    setFilters(emptyFilters(Object.keys(filters)))
    setPage(1)
  }

  const resetFilters = () => {
    setFilters({ ...emptyFilters(Object.keys(filters)), ...initialFilters })
    setPage(1)
  }

  return {
    total: rows.length,
    list,
    query,
    search,
    filters,
    filtering,
    clearFilters,
    resetFilters,
    // Props for one <FilterPill>: its options (with counts), the choice and the change handler
    filter: (key, values, labelOf = (v) => v) => ({
      options: values.map((value) => ({
        value,
        label: labelOf(value),
        count: rows.filter((r) => passes(r, key) && r[key] === value).length,
      })),
      selected: filters[key],
      onChange: (selected) => {
        setFilters((f) => ({ ...f, [key]: selected }))
        setPage(1)
      },
    }),
    sort,
    sortBy: (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 })),
    ...paginate(list, page, pageSize),
    setPage,
    pageSizeChoice,
    changePageSize: (size) => {
      savePageSize(size)
      setPage(1)
    },
    // After adding a row: restore default filters and go to the page where it lands.
    // nextRows is the full list including the new row.
    showRow: (id, nextRows) => {
      const visible = nextRows.filter((row) => Object.entries(initialFilters ?? {}).every(
        ([key, values]) => !values.length || values.includes(row[key]),
      ))
      const index = sortRows(visible, sort).findIndex((r) => r.id === id)
      setQuery('')
      resetFilters()
      setPage(Math.floor(Math.max(index, 0) / pageSize) + 1)
    },
  }
}
