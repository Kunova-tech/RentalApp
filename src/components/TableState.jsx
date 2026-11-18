// Shown instead of the table when there is nothing to list:
// either nothing exists yet, or the search found nothing.
export default function TableState({ icon: Icon, title, text, action }) {
  return (
    <div className="table-state">
      {Icon && (
        <span className="table-state__icon" aria-hidden="true">
          <Icon width={32} height={32} />
        </span>
      )}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  )
}
