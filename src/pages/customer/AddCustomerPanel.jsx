import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../components/ConfirmDialog'
import CompanyFormFields from './CompanyFormFields'
import SidePanel from '../../components/SidePanel'
import { AlertIcon, UserPlusIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { COMPANY_FIELDS, CUSTOMER_FORM_FIELD_ORDER as FIELD_ORDER, problemWith } from '../../utils/customers'
import '../../styles/Form.css'

const EMPTY = {
  name: '',
  phone: '',
  location: '',
  company: '',
  companyNo: '',
  companyLocation: '',
  rep: '',
  repPhone: '',
}

// "Add customer" form in a right-side panel.
// Checks a field when you leave it and everything when you press Save;
// while typing it only clears an error that is already shown.
export default function AddCustomerPanel({ open, onClose, onSaved }) {
  const { t } = useLanguage()
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const savingRef = useRef(false)
  const [showSummary, setShowSummary] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [summaryRequest, setSummaryRequest] = useState(0)
  const firstFieldRef = useRef(null)
  const summaryRef = useRef(null)

  // After a failed Save, move focus to the summary so it is read out first
  useEffect(() => {
    if (summaryRequest) summaryRef.current?.focus()
  }, [summaryRequest])

  const dirty = FIELD_ORDER.some((k) => values[k].trim())
  const errorKeys = FIELD_ORDER.filter((k) => COMPANY_FIELDS.includes(k) && errors[k])

  const reset = () => {
    setValues(EMPTY)
    setErrors({})
    setSaveError(false)
    setShowSummary(false)
    setConfirmOpen(false)
  }

  const close = () => {
    reset()
    onClose()
  }

  const requestClose = () => {
    if (savingRef.current) return
    if (confirmOpen) return
    if (dirty) setConfirmOpen(true)
    else close()
  }

  // Typing only re-checks errors that are already shown (one field can
  // change what another needs, e.g. filling the company clears "fill in either")
  const change = (name) => (e) => {
    const next = { ...values, [name]: e.target.value }
    setValues(next)
    setErrors((er) =>
      Object.fromEntries(Object.entries(er).map(([k, key]) => [k, key ? problemWith(k, next, { onSave: true }) : key])),
    )
  }

  const blur = (name) => () => setErrors((er) => ({ ...er, [name]: problemWith(name, values) }))

  const submit = async (e) => {
    e.preventDefault()
    if (savingRef.current) return
    const found = Object.fromEntries(FIELD_ORDER.map((k) => [k, problemWith(k, values, { onSave: true })]))
    setErrors(found)
    if (FIELD_ORDER.some((k) => found[k])) {
      setShowSummary(true)
      setSummaryRequest((n) => n + 1)
      return
    }
    const saved = Object.fromEntries(FIELD_ORDER.map((k) => [k, values[k].trim()]))
    savingRef.current = true
    setSaving(true)
    setSaveError(false)
    try {
      await onSaved(saved)
      reset()
    } catch (error) {
      setSaveError(true)
      if (error.fields) setErrors(error.fields)
      setShowSummary(true)
      setSummaryRequest((n) => n + 1)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const labelOf = (name) => t(`field.${name}`)

  return (
    <SidePanel
      open={open}
      title={t('addCustomer.title')}
      icon={UserPlusIcon}
      onRequestClose={requestClose}
      initialFocusRef={firstFieldRef}
      actions={{
        onCancel: requestClose,
        busy: saving,
        save: { form: 'add-customer-form', label: t('addCustomer.save'), busyLabel: t('customer.saving'), disabled: false },
      }}
    >
      <form id="add-customer-form" onSubmit={submit} noValidate>
        {saveError && <div className="form-summary" role="alert" ref={summaryRef} tabIndex={-1}>{t('customer.error.save')}</div>}
        {showSummary && errorKeys.length > 0 && (
          <div className="form-summary" ref={summaryRef} tabIndex={-1} role="alert">
            <AlertIcon width={20} height={20} />
            <div>
              <strong>
                {errorKeys.length === 1 ? t('form.fixOne') : t('form.fixMany', { count: errorKeys.length })}
              </strong>
              <ul>
                {errorKeys.map((k) => (
                  <li key={k}>
                    <a
                      href={`#customer-${k}`}
                      onClick={(e) => {
                        e.preventDefault()
                        document.getElementById(`customer-${k}`)?.focus()
                      }}
                    >
                      {labelOf(k)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <CompanyFormFields idPrefix="customer" values={values} errors={errors} saving={saving}
          change={change} blur={blur} firstFieldRef={firstFieldRef} />
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title={t('form.discard.title')}
        text={t('form.discard.text')}
        keepLabel={t('form.discard.keep')}
        confirmLabel={t('form.discard.confirm')}
        onKeep={() => {
          setConfirmOpen(false)
          firstFieldRef.current?.focus()
        }}
        onConfirm={close}
      />
    </SidePanel>
  )
}
