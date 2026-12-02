import { useLanguage } from '../contexts/LanguageContext'
import { useMediaQuery } from '../hooks/useMediaQuery'
import RowMenu from './RowMenu'
import HoverTip from './HoverTip'

// Action icons at the end of a table row.
// label: what the row is (e.g. the customer's name), used in screen-reader names.
// actions: [{ label, icon, onClick, danger }]. Danger actions (e.g. Delete)
// turn red on hover. Each icon shows its name on
// hover/focus. On tablets and phones there's no room, so all actions move into one ⋯ menu.
export default function RowActions({ actions, label }) {
  const { t } = useLanguage()
  const compact = useMediaQuery('(max-width: 1024px)')

  if (compact) {
    return (
      <RowMenu
        label={t('table.moreActions', { name: label })}
        items={actions.map((a) => ({ label: a.label, onSelect: a.onClick, danger: a.danger, disabled: a.disabled, disabledReason: a.disabledReason }))}
      />
    )
  }

  const safe = actions.filter((a) => !a.danger)
  const danger = actions.filter((a) => a.danger)

  const renderButton = ({ label: name, icon: Icon, onClick, danger: isDanger, disabled, disabledReason }) => {
    const button = <button
      key={name}
      type="button"
      className={`row-actions__btn${isDanger ? ' row-actions__btn--danger' : ''}`}
      data-tip={disabled && disabledReason ? undefined : name}
      aria-label={`${name} – ${label}`}
      aria-description={disabled ? disabledReason : undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
    >
      <Icon width={18} height={18} />
    </button>
    return disabled && disabledReason
      ? <HoverTip key={name} tip={disabledReason} icon={null} multiline>{button}</HoverTip>
      : button
  }

  return (
    <div className="row-actions">
      {safe.map(renderButton)}
      {danger.map(renderButton)}
    </div>
  )
}
