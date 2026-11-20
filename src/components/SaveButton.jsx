import { CheckIcon } from './icons'

// A form-associated submit button, including when it lives outside the form.
export default function SaveButton({ form, busy = false, busyLabel, disabled = false, children, ...props }) {
  return (
    <button {...props} type="submit" form={form} className="btn btn--primary" disabled={busy || disabled} aria-busy={busy || undefined}>
      <CheckIcon width={18} height={18} />
      {busy && busyLabel ? busyLabel : children}
    </button>
  )
}
