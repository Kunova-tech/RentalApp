import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../components/ConfirmDialog'
import { DetailInput, DetailNote, DetailRow, DetailSection } from '../../components/DetailList'
import SidePanel from '../../components/SidePanel'
// import { UserIcon } from '../../components/icons' // Restore with the Customer Details sections below.
import { AlertIcon, BuildingIcon, CheckIcon, ContactIcon, PencilIcon } from '../../components/icons'
import { useLanguage } from '../../components/../contexts/LanguageContext'
import { COMPANY_FIELDS, COMPANY_REQUIRED_FIELDS, CUSTOMER_FIELD_LIMITS, CUSTOMER_FORM_FIELD_ORDER as FIELD_ORDER, displayNameOf, initials, problemWith } from '../../components/../utils/customers'
import '../../styles/CustomerPage.css'
import '../../styles/Form.css'


// Labels and example text for each field
const FIELDS = {
  name: { label: 'field.name', ph: 'field.name.ph' },
  phone: { label: 'field.phone', ph: 'field.phone.ph', tel: true },
  location: { label: 'field.location', ph: 'field.location.ph' },
  company: { label: 'field.company', ph: 'field.company.ph' },
  companyNo: { label: 'field.companyNo', ph: 'field.companyNo.ph' },
  companyLocation: { label: 'field.companyLocation', ph: 'field.companyLocation.ph' },
  rep: { label: 'field.rep.short', ph: 'field.rep.ph' },
  repPhone: { label: 'field.repPhone.short', ph: 'field.phone.ph', tel: true },
}

const valuesOf = (customer) => Object.fromEntries(FIELD_ORDER.map((k) => [k, customer[k] ?? '']))
const comparableValue = (value) => value.replace(/\r\n?/g, '\n').trim()

// One customer in a right-side panel, in two modes:
// - view: everything from the form in groups (a missing group shows a short note)
// - edit: the same layout, with text boxes in place of the values. Changed
//   boxes turn blue, the footer counts the changes, and nothing is saved until
//   Save Changes. The same rules as Add Customer apply.
// startEditing: open straight in edit mode (the pencil icon in the table).
export default function CustomerDetailsPanel({ customer, startEditing = false, onClose, onSave }) {
  const { t } = useLanguage()
  // (The page renders this only while a customer is open, with a fresh key each time.)
  const [editing, setEditing] = useState(startEditing)
  const [values, setValues] = useState(() => valuesOf(customer))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const savingRef = useRef(false)
  const [showSummary, setShowSummary] = useState(false)
  const [summaryRequest, setSummaryRequest] = useState(0)
  const [confirm, setConfirm] = useState(null) // what to do after "Discard": 'view' or 'close'
  const firstInputRef = useRef(null)
  const summaryRef = useRef(null)
  const editButtonRef = useRef(null)

  const original = valuesOf(customer)
  const changed = FIELD_ORDER.filter((k) => comparableValue(values[k]) !== comparableValue(original[k]))
  const errorKeys = FIELD_ORDER.filter((k) => COMPANY_FIELDS.includes(k) && errors[k])

  // Entering edit mode puts the cursor in the first box;
  // going back to view mode returns it to the Edit button
  const wasEditing = useRef(editing)
  useEffect(() => {
    if (editing) firstInputRef.current?.focus()
    else if (wasEditing.current) editButtonRef.current?.focus()
    wasEditing.current = editing
  }, [editing])

  // After a failed Save, move focus to the summary so it is read out first
  useEffect(() => {
    if (summaryRequest) summaryRef.current?.focus()
  }, [summaryRequest])

  const leaveEditing = () => {
    setEditing(false)
    setValues(valuesOf(customer))
    setErrors({})
    setSaveError(false)
    setShowSummary(false)
    setConfirm(null)
  }

  // Cancel / close: ask first when something was changed
  const cancel = () => (changed.length ? setConfirm('view') : leaveEditing())
  const requestClose = () => {
    if (savingRef.current) return
    if (confirm) return
    if (editing && changed.length) setConfirm('close')
    else onClose()
  }

  // Typing only re-checks errors that are already shown
  const change = (name) => (e) => {
    const next = { ...values, [name]: e.target.value }
    setValues(next)
    setErrors((er) =>
      Object.fromEntries(Object.entries(er).map(([k, key]) => [k, key ? problemWith(k, next, { onSave: true }) : key])),
    )
  }
  const blur = (name) => () => setErrors((er) => ({ ...er, [name]: problemWith(name, values) }))

  const save = async (e) => {
    e.preventDefault()
    if (savingRef.current || changed.length === 0) return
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
      await onSave(saved)
      setValues(saved)
      setEditing(false)
      setErrors({})
      setShowSummary(false)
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

  const input = (name, extra = {}) => (
    <DetailInput
      key={name}
      ref={extra.first ? firstInputRef : undefined}
      id={`edit-${name}`}
      name={name}
      required={COMPANY_REQUIRED_FIELDS.includes(name) && COMPANY_FIELDS.some((key) => values[key].trim())}
      multiline={name === 'companyLocation'}
      disabled={saving}
      maxLength={CUSTOMER_FIELD_LIMITS[name]}
      label={`${t(FIELDS[name].label)}${['rep', 'repPhone'].includes(name) ? ` (${t('form.optional')})` : ''}`}
      value={values[name]}
      placeholder={t(FIELDS[name].ph)}
      type={FIELDS[name].tel ? 'tel' : 'text'}
      inputMode={FIELDS[name].tel ? 'tel' : undefined}
      autoComplete="off"
      changed={changed.includes(name)}
      error={errors[name] ? t(errors[name]) : ''}
      onChange={change(name)}
      onBlur={blur(name)}
    />
  )

  const name = displayNameOf(customer)
  // const hasCustomer = Boolean(customer.name)
  const hasCompany = Boolean(customer.company)

  const countText =
    changed.length === 0
      ? t('editCustomer.noChanges')
      : changed.length === 1
        ? t('editCustomer.changeOne')
        : t('editCustomer.changes', { count: changed.length })

  const footer = editing ? (
    <div className="form-actions">
      <span className={`detail-changes${changed.length ? ' detail-changes--some' : ''}`} aria-live="polite">
        {countText}
      </span>
      <button type="button" className="btn" onClick={cancel} disabled={saving}>
        {t('form.cancel')}
      </button>
      <button type="submit" form="edit-customer-form" className="btn btn--primary" disabled={saving || changed.length === 0}>
        <CheckIcon width={18} height={18} />
        {saving ? t('customer.saving') : t('editCustomer.save')}
      </button>
    </div>
  ) : (
    <div className="form-actions">
      <button type="button" className="btn" onClick={onClose}>
        {t('form.close')}
      </button>
      <button ref={editButtonRef} type="button" className="btn btn--primary" onClick={() => setEditing(true)}>
        <PencilIcon width={18} height={18} />
        {t('customerView.edit')}
      </button>
    </div>
  )

  return (
    <SidePanel
      open
      title={name}
      media={
        <span className="side-panel__media customer-avatar" aria-hidden="true">
          {initials(name)}
        </span>
      }
      onRequestClose={requestClose}
      initialFocusRef={startEditing ? firstInputRef : undefined}
      footer={footer}
    >
      {editing ? (
        <form id="edit-customer-form" onSubmit={save} noValidate>
          {saveError && <div className="form-summary" role="alert" ref={summaryRef} tabIndex={-1}>{t('customer.error.save')}</div>}
          <div className="detail-edit-note">
            <PencilIcon width={16} height={16} />
            {t('editCustomer.note')}
          </div>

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
                        href={`#edit-${k}`}
                        onClick={(e) => {
                          e.preventDefault()
                          document.getElementById(`edit-${k}`)?.focus()
                        }}
                      >
                        {t(FIELDS[k].label)}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Customer Details JSX is commented out below; saved customer values are retained. */}
          <DetailSection icon={BuildingIcon} tone="teal" title={t('addCustomer.section.company')}>
            {input('company', { first: true })}
            {input('companyNo')}
            {input('companyLocation')}
          </DetailSection>
          <DetailSection icon={ContactIcon} tone="violet" title={t('field.repGroup')}>
            {input('rep')}
            {input('repPhone')}
          </DetailSection>
          {/* Customer Details
          <DetailSection icon={UserIcon} tone="blue" title={t('addCustomer.section.customer')}>
            {input('name')}
            {input('phone')}
            {input('location')}
          </DetailSection>
          */}
        </form>
      ) : (
        <>
          <DetailSection icon={BuildingIcon} tone="teal" title={t('addCustomer.section.company')}>
            {hasCompany ? (
              <>
                <DetailRow label={t('field.company')} value={customer.company} />
                <DetailRow label={t('field.companyNo')} value={customer.companyNo} copy />
                <DetailRow label={t('field.companyLocation')} value={customer.companyLocation} multiline />
              </>
            ) : (
              <DetailNote>{t('customerView.individual')}</DetailNote>
            )}
          </DetailSection>
          {hasCompany && (
            <DetailSection icon={ContactIcon} tone="violet" title={t('field.repGroup')}>
              <DetailRow label={t('field.rep.short')} value={customer.rep} />
              <DetailRow label={t('field.repPhone.short')} value={customer.repPhone} copy copyLabel={t('field.repPhone')} />
            </DetailSection>
          )}
          {/* Customer Details
          <DetailSection icon={UserIcon} tone="blue" title={t('addCustomer.section.customer')}>
            {hasCustomer ? (
              <>
                <DetailRow label={t('field.name')} value={customer.name} />
                <DetailRow label={t('field.phone')} value={customer.phone} copy />
                <DetailRow label={t('field.location')} value={customer.location} />
              </>
            ) : (
              <DetailNote>{t('customerView.companyOnly')}</DetailNote>
            )}
          </DetailSection>
          */}
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirm)}
        title={t('editCustomer.discard.title')}
        text={t('editCustomer.discard.text')}
        keepLabel={t('form.discard.keep')}
        confirmLabel={t('form.discard.confirm')}
        onKeep={() => {
          setConfirm(null)
          firstInputRef.current?.focus()
        }}
        onConfirm={() => (confirm === 'close' ? onClose() : leaveEditing())}
      />
    </SidePanel>
  )
}
