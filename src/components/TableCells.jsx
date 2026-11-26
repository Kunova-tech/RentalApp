import { SortIcon } from './icons'
import HoverTip from './HoverTip'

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

// Long text on one line, cut with "…"; the full text shows on hover.
// With `tip`, the full text shows at once in the dark bubble (only when it is cut).
export function Clip({ text, tip = false }) {
  if (!text) return <span className="cell-empty">—</span>
  if (tip) return (
    <HoverTip tip={text} icon="none" multiline={text.length > 40} cut>
      <div className="cell-clip">{text}</div>
    </HoverTip>
  )
  return (
    <div className="cell-clip" title={text}>
      {text}
    </div>
  )
}
