import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../components/ConfirmDialog'
import FormField from '../components/FormField'
import SidePanel from '../components/SidePanel'
import { AlertIcon, BuildingIcon, CheckIcon, UserIcon, UserPlusIcon } from '../components/icons'
import { useLanguage } from '../js/context'
import '../css/Form.css'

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

const CUSTOMER_FIELDS = ['name', 'phone', 'location']
const COMPANY_FIELDS = ['company', 'companyNo', 'companyLocation', 'rep', 'repPhone']
const CUSTOMER_REQUIRED = { name: 'error.name', phone: 'error.phone', location: 'error.location' }
const PHONES = ['phone', 'repPhone']
const FIELD_ORDER = Object.keys(EMPTY)

const filled = (values, fields) => fields.some((k) => values[k].trim())

// A customer needs customer details, company details, or both:
// - once any customer field is filled, name, phone and location are all needed
// - once any company field is filled, the company name is needed
// - with nothing at all, Save points to both groups ("either will do")
// Returns the translation key of the problem with one field, or '' when fine.
// Phones accept spaces, dashes, brackets and "+"; only the digits are counted.
function problemWith(name, values, { onSave = false } = {}) {
  const v = values[name].trim()
  const hasCustomer = filled(values, CUSTOMER_FIELDS)
  const hasCompany = filled(values, COMPANY_FIELDS)
  if (!v) {
    if (CUSTOMER_REQUIRED[name] && hasCustomer) return CUSTOMER_REQUIRED[name]
    if (name === 'company' && hasCompany) return 'error.company'
    if (onSave && !hasCustomer && !hasCompany) {
      if (name === 'name') return 'error.eitherCustomer'
      if (name === 'company') return 'error.eitherCompany'
    }
    return ''
  }
  if (PHONES.includes(name)) {
    const digits = v.replace(/\D/g, '').length
    if (digits < 9 || digits > 12) return 'error.phoneFormat'
  }
  return ''
}

// "Add customer" form in a right-side panel.
// Checks a field when you leave it and everything when you press Save;
// while typing it only clears an error that is already shown.
// Design only: Save hands the values to the page; nothing is stored on a server yet.
export default function AddCustomerPanel({ open, onClose, onSaved }) {
  const { t } = useLanguage()
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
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
  const errorKeys = FIELD_ORDER.filter((k) => errors[k])

  const reset = () => {
    setValues(EMPTY)
    setErrors({})
    setShowSummary(false)
    setConfirmOpen(false)
  }

  const close = () => {
    reset()
    onClose()
  }

  const requestClose = () => {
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

  const submit = (e) => {
    e.preventDefault()
    const found = Object.fromEntries(FIELD_ORDER.map((k) => [k, problemWith(k, values, { onSave: true })]))
    setErrors(found)
    if (FIELD_ORDER.some((k) => found[k])) {
      setShowSummary(true)
      setSummaryRequest((n) => n + 1)
      return
    }
    const saved = Object.fromEntries(FIELD_ORDER.map((k) => [k, values[k].trim()]))
    reset()
    onSaved(saved)
  }

  const field = (name, extra = {}) => ({
    id: `customer-${name}`,
    name,
    value: values[name],
    onChange: change(name),
    onBlur: blur(name),
    error: errors[name] ? t(errors[name]) : '',
    ...extra,
  })

  const labelOf = (name) => t(`field.${name}`)

  return (
    <SidePanel
      open={open}
      title={t('addCustomer.title')}
      icon={UserPlusIcon}
      onRequestClose={requestClose}
      initialFocusRef={firstFieldRef}
      footer={
        <div className="form-actions">
          <button type="button" className="btn" onClick={requestClose}>
            {t('form.cancel')}
          </button>
          <button type="submit" form="add-customer-form" className="btn btn--primary">
            <CheckIcon width={18} height={18} />
            {t('addCustomer.save')}
          </button>
        </div>
      }
    >
      <form id="add-customer-form" onSubmit={submit} noValidate>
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

        <section className="form-section" aria-labelledby="section-customer">
          <div className="form-section__head">
            <span className="form-section__icon form-section__icon--blue" aria-hidden="true">
              <UserIcon width={20} height={20} />
            </span>
            <div>
              <h3 className="form-section__title" id="section-customer">
                {t('addCustomer.section.customer')}
              </h3>
              <p className="form-section__note">{t('addCustomer.section.customerNote')}</p>
            </div>
          </div>
          <div className="form-grid">
            <FormField
              ref={firstFieldRef}
              {...field('name', { label: labelOf('name'), autoComplete: 'name', placeholder: t('field.name.ph') })}
            />
            <FormField
              {...field('phone', {
                label: labelOf('phone'),
                type: 'tel',
                inputMode: 'tel',
                autoComplete: 'tel',
                placeholder: t('field.phone.ph'),
                hint: t('field.phone.hint'),
              })}
            />
            <FormField
              {...field('location', {
                label: labelOf('location'),
                autoComplete: 'address-level2',
                placeholder: t('field.location.ph'),
              })}
            />
          </div>
        </section>

        <section className="form-section" aria-labelledby="section-company">
          <div className="form-section__head">
            <span className="form-section__icon form-section__icon--teal" aria-hidden="true">
              <BuildingIcon width={20} height={20} />
            </span>
            <div>
              <h3 className="form-section__title" id="section-company">
                {t('addCustomer.section.company')}
              </h3>
              <p className="form-section__note">{t('addCustomer.section.companyNote')}</p>
            </div>
          </div>
          <div className="form-grid">
            <FormField
              {...field('company', {
                label: labelOf('company'),
                autoComplete: 'organization',
                placeholder: t('field.company.ph'),
              })}
            />
            <FormField
              {...field('companyNo', {
                label: labelOf('companyNo'),
                optional: true,
                placeholder: t('field.companyNo.ph'),
                hint: t('field.companyNo.hint'),
              })}
            />
            <FormField
              {...field('companyLocation', {
                label: labelOf('companyLocation'),
                optional: true,
                placeholder: t('field.companyLocation.ph'),
              })}
            />
            {/* Contact person: grouped so the short labels still make sense */}
            <fieldset className="form-subgroup">
              <legend>{t('field.repGroup')}</legend>
              <div className="form-grid">
                <FormField
                  {...field('rep', {
                    label: t('field.rep.short'),
                    optional: true,
                    autoComplete: 'off',
                    placeholder: t('field.rep.ph'),
                  })}
                />
                <FormField
                  {...field('repPhone', {
                    label: t('field.repPhone.short'),
                    optional: true,
                    type: 'tel',
                    inputMode: 'tel',
                    placeholder: t('field.phone.ph'),
                  })}
                />
              </div>
            </fieldset>
          </div>
        </section>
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
