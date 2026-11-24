export const tableColumnClass = (column) => [
  column.align === 'right' && 'num', column.priority && `col-${column.priority}`, column.className,
].filter(Boolean).join(' ')
