import { SortHeader } from './TableCells'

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
export default function DataTable({ columns, rows, sort, onSort, highlightId, className = '', rowClassName }) {
  const classesOf = (col) =>
    [col.align === 'right' && 'num', col.priority && `col-${col.priority}`, col.className].filter(Boolean).join(' ')

  return (
    <div className="data-table-wrap">
      <table className={`data-table ${className}`}>
        <thead>
          <tr>
            {columns.map((col) =>
              col.sortable ? (
                <SortHeader
                  key={col.key}
                  col={col.sortKey ?? col.key}
                  label={col.label}
                  sort={sort}
                  onSort={onSort}
                  className={classesOf(col)}
                />
              ) : (
                <th key={col.key} className={classesOf(col) || undefined}>
                  {col.label}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={[row.id === highlightId && 'is-new', rowClassName?.(row)].filter(Boolean).join(' ') || undefined}>
              {columns.map((col) => (
                <td key={col.key} className={classesOf(col) || undefined}>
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
