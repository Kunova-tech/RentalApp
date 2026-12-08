import { useLanguage } from '../contexts/LanguageContext'
import { PAGE_SIZES } from '../hooks/useTableState'
import PageSizeSelect from './PageSizeSelect'
import Pagination from './Pagination'

// Under a table: "Showing 1–10 of 42 | 10 rows" on the left, page buttons on the right
export default function TableFooter({
  from,
  to,
  total,
  page,
  pageCount,
  onPageChange,
  pageSize,
  onPageSizeChange,
  summary,
}) {
  const { t } = useLanguage()

  // "Showing {range} of {total}" with the numbers in bold
  const showing = t('table.showing')
    .split(/(\{range\}|\{total\})/)
    .map((part, i) =>
      part === '{range}' ? (
        <strong key={i}>
          {from}–{to}
        </strong>
      ) : part === '{total}' ? (
        <strong key={i}>{total}</strong>
      ) : (
        part
      ),
    )

  return (
    <div className="data-footer">
      {summary}
      {total > 0 && (
        <div className="data-footer__controls">
          <div className="data-footer__info">
            <span>{showing}</span>
            <span className="data-footer__divider" aria-hidden="true" />
            <PageSizeSelect
              value={pageSize}
              options={PAGE_SIZES}
              onChange={onPageSizeChange}
            />
          </div>
          <Pagination page={page} pageCount={pageCount} onChange={onPageChange} />
        </div>
      )}
    </div>
  )
}
