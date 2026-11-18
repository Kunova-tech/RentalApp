import { SortIcon } from './icons'

// Header cell that can be clicked to sort; shows the arrow when it is the active column
export function SortHeader({ col, label, sort, onSort, className = '' }) {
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
export function Clip({ text }) {
  if (!text) return <span className="cell-empty">—</span>
  return (
    <div className="cell-clip" title={text}>
      {text}
    </div>
  )
}
