import TableHead from './TableHead'
import { tableColumnClass } from '../utils/tables'

// The one table used on every list page, so all tables look the same:
// same header and row height, same padding, zebra rows and sort arrows.
//
// columns: [{
//   key:       field shown in the cell (and sorted on)
//   label:     header text
//   sortable:  header can be clicked to sort (sortKey: sort on another field)
//   align:     'right' for amounts (numbers line up), default left
//   priority:  which screens drop the column when space runs out:
//              'p2' (hidden on phones), 'p3' (below 1200px), 'wide' (below 1550px)
//   className: extra class for the header and cells
//   render:    (row) => cell content; without it the value is shown, or "—" when empty
// }]
// End with the Action column from useActionColumn().
// highlightId: row to flash light blue, e.g. one that was just added.
export default function DataTable({ columns, rows, sort, onSort, highlightId, className = '', rowClassName, onRowClick }) {

  return (
    <div className="data-table-wrap">
      <table className={`data-table ${className}`}>
        <TableHead columns={columns} sort={sort} onSort={onSort} />
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={[row.id === highlightId && 'is-new', rowClassName?.(row)].filter(Boolean).join(' ') || undefined}
              onClick={onRowClick ? (event) => {
                if (event.target.closest('input, button, a, select, textarea, label, [role="button"], [contenteditable="true"]')) return
                onRowClick(row)
              } : undefined}>
              {columns.map((col) => (
                <td key={col.key} className={tableColumnClass(col) || undefined}>
                  {col.render ? col.render(row) : (row[col.key] ?? '') === '' ? <Empty /> : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Empty() {
  return <span className="cell-empty">—</span>
}
