import { forwardRef } from 'react'
import CopyButton from './CopyButton'
import { AlertIcon } from './icons'
import '../styles/Details.css'

// Read-only details shown in groups, e.g. in a "View" side panel.
//   <DetailSection icon={UserIcon} tone="blue" title="Customer Details">
//     <DetailRow label="Phone Number" value="+60 12-345 6789" copy />
//   </DetailSection>
// tone: blue | teal | violet (colour of the small icon)
export function DetailSection({ icon: Icon, tone = 'blue', title, className, children }) {
  return (
    <section className={className ? `detail-section ${className}` : 'detail-section'}>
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
export function DetailRow({ label, value, copy = false, copyLabel = label, multiline = false }) {
  return (
    <div className="detail-row">
      <dt>{label}</dt>
      <dd className={multiline ? 'detail-value--multiline' : undefined}>{value || <span className="detail-row__empty">-</span>}</dd>
      <span className="detail-row__extra">{copy && value && <CopyButton value={value} label={copyLabel} />}</span>
    </div>
  )
}

// A short note in place of the rows, e.g. "Individual customer — no company details."
export function DetailNote({ children }) {
  return <p className="detail-note">{children}</p>
}

// The same line in edit mode: the value becomes a text box in the same place.
// changed: shown in blue once it differs from what was saved; error: shown under the box.
export const DetailInput = forwardRef(function DetailInput({ id, label, changed, error, multiline = false, type = 'text', ...inputProps }, ref) {
  const errorId = error ? `${id}-error` : undefined
  const Control = multiline ? 'textarea' : 'input'
  return (
    <div
      className={`detail-row detail-row--edit${changed ? ' detail-row--changed' : ''}${error ? ' detail-row--invalid' : ''}`}
    >
      <dt>
        <label htmlFor={id}>{label}</label>
      </dt>
      <dd>
        <Control
          ref={ref}
          id={id}
          className="detail-input"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={errorId}
          {...(multiline ? { rows: 3 } : { type })}
          {...inputProps}
        />
        {error && (
          <div className="detail-row__error" id={errorId}>
            <AlertIcon width={14} height={14} />
            <span>{error}</span>
          </div>
        )}
      </dd>
      <span className="detail-row__extra" />
    </div>
  )
})
