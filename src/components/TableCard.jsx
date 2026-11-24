import { useLanguage } from '../contexts/LanguageContext'
import { FilterIcon, PlusIcon, SearchIcon } from './icons'
import SearchBox from './SearchBox'
import TableFooter from './TableFooter'
import TableState from './TableState'
import '../styles/Table.css'

// The glass card every list page uses: toolbar on top (search, filter pills,
// count, main button), then the table and its footer — or a message when
// there is nothing to show (no rows yet, nothing matches the filters or the search).
//
// table:       result of useTableState()
// label:       name of the card for screen readers (usually the page name)
// search:      { placeholder, label }
// filters:     the <FilterPill>s
// count:       (n) => text such as "14 machines"
// addLabel / onAdd: the main button on the right
// empty:       { icon, title, text } when there are no rows at all
// filterEmpty: { title, text } when the filters hide every row
// summary:     optional key figures shown above the table (only when there are rows)
// children:    the <DataTable>
export default function TableCard({
  table,
  label,
  search,
  filters,
  count,
  addLabel,
  onAdd,
  toolbarActions,
  empty,
  filterEmpty,
  summary,
  children,
  loading = false,
  loadingText,
  loadError = '',
  onRetry,
}) {
  const { t } = useLanguage()

  const addButton = addLabel && (
    <button type="button" className="btn btn--primary" onClick={onAdd} disabled={loading || Boolean(loadError)}>
      <PlusIcon width={18} height={18} />
      <span className="btn__label">{addLabel}</span>
    </button>
  )

  let body
  if (loading) {
    body = <div role="status"><TableState title={loadingText || t('customer.loading')} /></div>
  } else if (loadError) {
    body = <div role="alert"><TableState title={loadError} action={<button type="button" className="btn" onClick={onRetry}>{t('customer.retry')}</button>} /></div>
  } else if (table.total === 0) {
    body = <TableState icon={empty.icon} title={empty.title} text={empty.text} action={addButton} />
  } else if (table.list.length === 0 && table.filtering) {
    body = (
      <TableState
        icon={FilterIcon}
        title={filterEmpty.title}
        text={filterEmpty.text}
        action={
          <button type="button" className="btn" onClick={table.clearFilters}>
            {t('filter.clear')}
          </button>
        }
      />
    )
  } else if (table.list.length === 0) {
    body = (
      <TableState
        icon={SearchIcon}
        title={t('table.noResults.title', { term: table.query.trim() })}
        text={t('table.noResults.text')}
        action={
          <button type="button" className="btn" onClick={() => table.search('')}>
            {t('table.clearSearch')}
          </button>
        }
      />
    )
  } else {
    body = (
      <>
        {summary}
        {children}
        <TableFooter
          from={table.from}
          to={table.to}
          total={table.list.length}
          page={table.currentPage}
          pageCount={table.pageCount}
          onPageChange={table.setPage}
          pageSizeChoice={table.pageSizeChoice}
          onPageSizeChange={table.changePageSize}
        />
      </>
    )
  }

  return (
    <section className="data-card" aria-label={label}>
      <div className="data-toolbar">
        <SearchBox value={table.query} onChange={table.search} placeholder={search.placeholder} label={search.label} />
        {filters && (
          <div className="filter-group">
            {filters}
            {table.filtering && (
              <button type="button" className="link-btn" onClick={table.clearFilters}>
                {t('filter.clear')}
              </button>
            )}
          </div>
        )}
        {/* Announced to screen readers when the search changes the count */}
        <span className="data-toolbar__count" role="status" aria-live="polite">
          {count(table.list.length)}
        </span>
        {toolbarActions ? <div className="data-toolbar__actions">{toolbarActions}{addButton}</div> : addButton}
      </div>

      {body}
    </section>
  )
}
