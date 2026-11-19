import { useLanguage } from '../contexts/LanguageContext'
import { useMediaQuery } from '../hooks/useMediaQuery'
import RowMenu from './RowMenu'

// Action icons at the end of a table row.
// label: what the row is (e.g. the customer's name), used in screen-reader names.
// actions: [{ label, icon, onClick, danger }]. Danger actions (e.g. Delete)
// sit after a divider and turn red on hover. Each icon shows its name on
// hover/focus. On tablets and phones there's no room, so all actions move into one ⋯ menu.
export default function RowActions({ actions, label }) {
  const { t } = useLanguage()
  const compact = useMediaQuery('(max-width: 1024px)')

  if (compact) {
    return (
      <RowMenu
        label={t('table.moreActions', { name: label })}
        items={actions.map((a) => ({ label: a.label, onSelect: a.onClick, danger: a.danger }))}
      />
    )
  }

  const safe = actions.filter((a) => !a.danger)
  const danger = actions.filter((a) => a.danger)

  const renderButton = ({ label: name, icon: Icon, onClick, danger: isDanger }) => (
    <button
      key={name}
      type="button"
      className={`row-actions__btn${isDanger ? ' row-actions__btn--danger' : ''}`}
      data-tip={name}
      aria-label={`${name} – ${label}`}
      onClick={onClick}
    >
      <Icon width={18} height={18} />
    </button>
  )

  return (
    <div className="row-actions">
      {safe.map(renderButton)}
      {danger.length > 0 && <span className="row-actions__divider" aria-hidden="true" />}
      {danger.map(renderButton)}
    </div>
  )
}
