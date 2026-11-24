import { SortHeader } from './TableCells'
import { tableColumnClass } from '../utils/tables'

export default function TableHead({ columns, sort, onSort }) {
  return <thead><tr>{columns.map((column) => column.sortable
    ? <SortHeader key={column.key} col={column.sortKey ?? column.key} label={column.label}
      sort={sort} onSort={onSort} className={tableColumnClass(column)} />
    : <th key={column.key} scope="col" className={tableColumnClass(column) || undefined}>{column.label}</th>,
  )}</tr></thead>
}
