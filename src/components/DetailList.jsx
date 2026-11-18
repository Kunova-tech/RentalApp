import CopyButton from './CopyButton'
import '../css/Details.css'

// Read-only details shown in groups, e.g. in a "View" side panel.
//   <DetailSection icon={UserIcon} tone="blue" title="Customer Details">
//     <DetailRow label="Phone Number" value="+60 12-345 6789" copy />
//   </DetailSection>
// tone: blue | teal | violet (colour of the small icon)
export function DetailSection({ icon: Icon, tone = 'blue', title, children }) {
  return (
    <section className="detail-section">
      <h3 className="detail-section__title">
        <span className={`detail-section__icon detail-section__icon--${tone}`} aria-hidden="true">
          <Icon width={18} height={18} />
        </span>
        {title}
      </h3>
      <dl className="detail-section__list">{children}</dl>
    </section>
  )
}

// One label + value line; empty values show "—". copy adds a copy button
// (copyLabel names it when the label alone is ambiguous, e.g. two phone numbers).
export function DetailRow({ label, value, copy = false, copyLabel = label }) {
  return (
    <div className="detail-row">
      <dt>{label}</dt>
      <dd>{value || <span className="detail-row__empty">—</span>}</dd>
      <span className="detail-row__extra">{copy && value && <CopyButton value={value} label={copyLabel} />}</span>
    </div>
  )
}

// A short note in place of the rows, e.g. "Individual customer — no company details."
export function DetailNote({ children }) {
  return <p className="detail-note">{children}</p>
}
