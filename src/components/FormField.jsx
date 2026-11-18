import { forwardRef } from 'react'
import { useLanguage } from '../js/context'
import { AlertIcon } from './icons'

// Labelled text field with optional hint and an error message underneath.
// The error replaces the hint and is linked for screen readers.
const FormField = forwardRef(function FormField(
  { id, label, optional = false, hint, error, className = '', ...inputProps },
  ref,
) {
  const { t } = useLanguage()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined

  return (
    <div className={`form-field${error ? ' form-field--invalid' : ''} ${className}`}>
      <label htmlFor={id}>
        {label}
        {optional && <span className="form-field__optional">{t('form.optional')}</span>}
      </label>
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={[errorId, hintId].filter(Boolean).join(' ') || undefined}
        {...inputProps}
      />
      {error ? (
        <div className="form-field__error" id={errorId}>
          <AlertIcon width={15} height={15} />
          <span>{error}</span>
        </div>
      ) : (
        hint && (
          <div className="form-field__hint" id={hintId}>
            {hint}
          </div>
        )
      )}
    </div>
  )
})

export default FormField
