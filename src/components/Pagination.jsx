import { useLanguage } from '../contexts/LanguageContext'
import { ChevronFirstIcon, ChevronLastIcon, ChevronLeftIcon, ChevronRightIcon } from './icons'

// Pages to show, with "…" where pages are skipped, e.g. 1 … 4 5 6 … 10.
// Up to 7 pages are all shown.
function pageList(current, count) {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1)
  const keep = new Set([1, count, current - 1, current, current + 1])
  if (current <= 3) [2, 3, 4].forEach((p) => keep.add(p))
  if (current >= count - 2) [count - 1, count - 2, count - 3].forEach((p) => keep.add(p))
  const pages = [...keep].filter((p) => p >= 1 && p <= count).sort((a, b) => a - b)
  const out = []
  pages.forEach((p, i) => {
    if (i > 0 && p - pages[i - 1] > 1) out.push(`gap-${p}`)
    out.push(p)
  })
  return out
}

// Page buttons under a table: |‹ ‹ 1 2 3 … 9 › ›|
export default function Pagination({ page, pageCount, onChange }) {
  const { t } = useLanguage()
  if (pageCount <= 1) return null

  const arrow = (target, label, Icon, extra = '') => (
    <button
      type="button"
      className={`pager__btn ${extra}`}
      disabled={target < 1 || target > pageCount || target === page}
      aria-label={label}
      onClick={() => onChange(target)}
    >
      <Icon width={16} height={16} />
    </button>
  )

  return (
    <nav className="pager" aria-label={t('table.pagination')}>
      {arrow(1, t('table.first'), ChevronFirstIcon, 'pager__btn--edge')}
      {arrow(page - 1, t('table.prev'), ChevronLeftIcon)}
      {pageList(page, pageCount).map((p) =>
        typeof p === 'string' ? (
          <span key={p} className="pager__gap" aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            className="pager__btn"
            aria-current={p === page ? 'page' : undefined}
            aria-label={t('table.page', { page: p })}
            onClick={() => onChange(p)}
          >
            {p}
          </button>
        ),
      )}
      {arrow(page + 1, t('table.next'), ChevronRightIcon)}
      {arrow(pageCount, t('table.last'), ChevronLastIcon, 'pager__btn--edge')}
    </nav>
  )
}
