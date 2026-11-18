import { useState } from 'react'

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
