import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../components/ConfirmDialog'
import { DetailNote, DetailRow, DetailSection } from '../../components/DetailList'
import SidePanel from '../../components/SidePanel'
// import { UserIcon } from '../../components/icons' // Restore with the Customer Details sections below.
import { AlertIcon, BuildingIcon, ContactIcon, PencilIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { COMPANY_FIELDS, CUSTOMER_FORM_FIELD_ORDER as FIELD_ORDER, displayNameOf, initials, problemWith } from '../../utils/customers'
import '../../styles/CustomerPage.css'
import '../../styles/Form.css'
import CompanyFormFields from './CompanyFormFields'


const valuesOf = (customer) => Object.fromEntries(FIELD_ORDER.map((k) => [k, customer[k] ?? '']))
const comparableValue = (value) => value.replace(/\r\n?/g, '\n').trim()

// View company details or open the shared company form for editing.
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

  const name = displayNameOf(customer)
  // const hasCustomer = Boolean(customer.name)
  const hasCompany = Boolean(customer.company)

  const actions = editing ? {
    onCancel: cancel,
    busy: saving,
    save: { form: 'edit-customer-form', label: t('editCustomer.save'), busyLabel: t('customer.saving'), disabled: changed.length === 0 },
  } : {
    onCancel: onClose,
    cancelLabel: t('form.close'),
    primary: onSave ? { icon: PencilIcon, label: t('customerView.edit'), onClick: () => setEditing(true) } : undefined,
  }

  return (
    <SidePanel
      open
      title={editing ? t('customerView.edit') : name}
      subtitle={editing ? name : undefined}
      icon={editing ? PencilIcon : undefined}
      media={editing ? undefined : (
        <span className="side-panel__media customer-avatar" aria-hidden="true">
          {initials(name)}
        </span>
      )}
      onRequestClose={requestClose}
      initialFocusRef={startEditing ? firstInputRef : undefined}
      actions={actions}
      primaryActionRef={editButtonRef}
    >
      {editing ? (
        <form id="edit-customer-form" onSubmit={save} noValidate>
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
                        href={`#edit-${k}`}
                        onClick={(e) => {
                          e.preventDefault()
                          document.getElementById(`edit-${k}`)?.focus()
                        }}
                      >
                        {t(['rep', 'repPhone'].includes(k) ? `field.${k}.short` : `field.${k}`)}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <CompanyFormFields idPrefix="edit" values={values} errors={errors} saving={saving}
            change={change} blur={blur} firstFieldRef={firstInputRef} />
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
