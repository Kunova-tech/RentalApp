import { forwardRef } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import { AlertIcon } from './icons'
import Dropdown from './Dropdown'

// Labelled text field with optional hint and an error message underneath.
// The error replaces the hint and is linked for screen readers.
// prefix: short text inside the box before the value (e.g. "RM").
// children: <option>s turn the field into a dropdown.
// keepHint: still show the hint under an error (when the hint helps fix it).
// action: a small button placed right of the box (e.g. "+" to add a choice).
const FormField = forwardRef(function FormField(
  { id, label, optional = false, hint, error, keepHint = false, prefix, children, multiline = false, action, className = '', ...inputProps },
  ref,
) {
  const { t } = useLanguage()
  const showHint = hint && (!error || keepHint)
  const hintId = showHint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const controlProps = {
    'aria-invalid': error ? 'true' : undefined,
    'aria-describedby': [errorId, hintId].filter(Boolean).join(' ') || undefined,
    ...inputProps,
  }

  const control = children ? (
    <Dropdown ref={ref} id={id} className="form-field__select" {...controlProps}>
      {children}
    </Dropdown>
  ) : multiline ? (
    <textarea ref={ref} id={id} rows={3} {...controlProps} />
  ) : prefix ? (
    <div className="form-field__affix">
      <span aria-hidden="true">{prefix}</span>
      <input ref={ref} id={id} {...controlProps} />
    </div>
  ) : (
    <input ref={ref} id={id} {...controlProps} />
  )

  return (
    <div className={`form-field${error ? ' form-field--invalid' : ''} ${className}`}>
      <label htmlFor={id}>
        {label}
        {optional && <span className="form-field__optional">{t('form.optional')}</span>}
      </label>
      {action ? (
        <div className="form-field__with-action">
          {control}
          {action}
        </div>
      ) : (
        control
      )}
      {error && (
        <div className="form-field__error" id={errorId}>
          <AlertIcon width={15} height={15} />
          <span>{error}</span>
        </div>
      )}
      {showHint && (
        <div className="form-field__hint" id={hintId}>
          {hint}
        </div>
      )}
    </div>
  )
})

export default FormField
