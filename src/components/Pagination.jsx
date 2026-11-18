import { useLanguage } from '../js/context'

// Page buttons under a table: ‹ 1 2 3 ›
export default function Pagination({ page, pageCount, onChange }) {
  const { t } = useLanguage()
  if (pageCount <= 1) return null

  return (
    <nav className="pager" aria-label={t('table.pagination')}>
      <button type="button" className="pager__btn" disabled={page === 1} aria-label={t('table.prev')} onClick={() => onChange(page - 1)}>
        ‹
      </button>
      {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          className="pager__btn"
          aria-current={n === page ? 'page' : undefined}
          aria-label={t('table.page', { page: n })}
          onClick={() => onChange(n)}
        >
          {n}
        </button>
      ))}
      <button type="button" className="pager__btn" disabled={page === pageCount} aria-label={t('table.next')} onClick={() => onChange(page + 1)}>
        ›
      </button>
    </nav>
  )
}
