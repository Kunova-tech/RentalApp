import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../components/ConfirmDialog'
import FormField from '../../components/FormField'
import SegmentedField from '../../components/SegmentedField'
import SidePanel from '../../components/SidePanel'
import { AlertIcon, CartIcon, CheckIcon, MachineIcon, WrenchIcon } from '../../components/icons'
import { useLanguage } from '../../components/../contexts/LanguageContext'
import { MACHINE_TYPES } from '../../components/../constants/machineTypes'
import { machineApi } from '../../components/../api/machineApi'
import { MACHINE_FIELDS, MACHINE_REQUIRED, MACHINE_LIMITS, MACHINE_MONEY as MONEY, machineChanged, machineMoney as money, machinePayload, machineProblem, machineValues, moneyNumber as toNumber } from '../../components/../utils/machines'
import '../../styles/Form.css'

const EMPTY = machineValues()
const FIELD_ORDER = MACHINE_FIELDS

// Next TES No after the highest one in use, e.g. TES0014 → TES0015
function nextTesNo(machines) {
  const max = Math.max(0, ...machines.map((m) => Number(m.tesNo.replace(/\D/g, '')) || 0))
  return `TES${String(max + 1).padStart(4, '0')}`
}

// "Add Machine" form in a right-side panel (same behaviour as Add Customer).
// A field is checked when you leave it and everything when you press Save.
// TES No and Unit No must not already belong to another machine.
export default function AddMachinePanel({ open, machines, machine, onClose, onSaved }) {
  const { t } = useLanguage()
  const [values, setValues] = useState(() => machineValues(machine))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const savingRef = useRef(false)
  const [showSummary, setShowSummary] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [summaryRequest, setSummaryRequest] = useState(0)
  const firstFieldRef = useRef(null)
  const summaryRef = useRef(null)
  const [reservedTes, setReservedTes] = useState('')

  useEffect(() => {
    if (!open || machine) return
    const controller = new AbortController()
    machineApi.nextTesNo(controller.signal)
      .then((tes) => { if (!controller.signal.aborted) setReservedTes(tes) })
      .catch(() => {}) // Saving still checks uniqueness if the suggestion is unavailable.
    return () => controller.abort()
  }, [open, machine])

  // After a failed Save, move focus to the summary so it is read out first
  useEffect(() => {
    if (summaryRequest) summaryRef.current?.focus()
  }, [summaryRequest])

  const suggestedTes = reservedTes || nextTesNo(machines)

  const problemWith = (name, value) => machineProblem(name, value, machines, machine?.id)
  const hasChanges = machine ? machineChanged(values, machineValues(machine)) : true

  const dirty = machine ? hasChanges : FIELD_ORDER.some((k) => k !== 'condition' && values[k].trim()) || values.condition !== EMPTY.condition
  const errorKeys = FIELD_ORDER.filter((k) => errors[k])

  const reset = () => {
    setValues(EMPTY)
    setErrors({})
    setSaveError(false)
    setShowSummary(false)
    setConfirmOpen(false)
    setReservedTes('')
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

  const set = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }))
    if (errors[name]) setErrors((er) => ({ ...er, [name]: problemWith(name, value) }))
  }

  const change = (name) => (e) => set(name, e.target.value)

  // Leaving a field checks it; a valid amount is tidied to "75,000.00"
  const blur = (name) => () => {
    const problem = problemWith(name, values[name])
    setErrors((er) => ({ ...er, [name]: problem }))
    if (MONEY.includes(name) && !problem && values[name].trim()) {
      setValues((v) => ({ ...v, [name]: money.format(toNumber(v[name])) }))
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    if (savingRef.current || !hasChanges) return
    const found = Object.fromEntries(FIELD_ORDER.map((k) => [k, problemWith(k, values[k])]))
    setErrors(found)
    if (FIELD_ORDER.some((k) => found[k])) {
      setShowSummary(true)
      setSummaryRequest((n) => n + 1)
      return
    }
    savingRef.current = true
    setSaving(true)
    setSaveError(false)
    try {
      await onSaved(machinePayload(values))
      if (!machine) reset()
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

  const field = (name, extra = {}) => ({
    id: `machine-${name}`,
    name,
    disabled: saving,
    required: Boolean(MACHINE_REQUIRED[name]),
    maxLength: MACHINE_LIMITS[name],
    value: values[name],
    onChange: change(name),
    onBlur: blur(name),
    error: errors[name] ? t(errors[name].key, errors[name].vars) : '',
    label: t(`machineField.${name}`),
    autoComplete: 'off',
    ...extra,
  })

  const moneyField = (name, extra = {}) =>
    field(name, { prefix: 'RM', inputMode: 'decimal', placeholder: '0.00', ...extra })

  return (
    <SidePanel
      open={open}
      title={machine ? t('editMachine.title', { unit: machine.unitNo }) : t('addMachine.title')}
      icon={MachineIcon}
      onRequestClose={requestClose}
      initialFocusRef={firstFieldRef}
      footer={
        <div className="form-actions">
          <button type="button" className="btn" onClick={requestClose} disabled={saving}>
            {t('form.cancel')}
          </button>
          <button type="submit" form="add-machine-form" className="btn btn--primary" disabled={saving || !hasChanges}>
            <CheckIcon width={18} height={18} />
            {saving ? t('machine.saving') : t(machine ? 'editMachine.save' : 'addMachine.save')}
          </button>
        </div>
      }
    >
      <form id="add-machine-form" onSubmit={submit} noValidate aria-busy={saving}>
        {saveError && <div className="form-summary" ref={summaryRef} tabIndex={-1} role="alert">{t('machine.error.save')}</div>}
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
                      href={`#machine-${k}`}
                      onClick={(e) => {
                        e.preventDefault()
                        document.getElementById(`machine-${k}`)?.focus()
                      }}
                    >
                      {t(`machineField.${k}`)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <section className="form-section" aria-labelledby="section-purchase">
          <div className="form-section__head">
            <span className="form-section__icon form-section__icon--blue" aria-hidden="true">
              <CartIcon width={20} height={20} />
            </span>
            <div>
              <h3 className="form-section__title" id="section-purchase">
                {t('addMachine.section.purchase')}
              </h3>
              <p className="form-section__note">{t('addMachine.section.purchaseNote')}</p>
            </div>
          </div>
          <div className="form-grid">
            <FormField ref={firstFieldRef} {...field('supplier', { placeholder: t('machineField.supplier.ph') })} />
            <div className="form-grid form-grid--2">
              <SegmentedField
                name="condition"
                disabled={saving}
                label={t('machineField.condition')}
                value={values.condition}
                onChange={(v) => set('condition', v)}
                options={[
                  { value: 'new', label: t('machine.condition.new'), tone: 'green' },
                  { value: 'used', label: t('machine.condition.used'), tone: 'blue' },
                ]}
              />
              <FormField {...moneyField('cost')} />
            </div>
          </div>
        </section>

        <section className="form-section" aria-labelledby="section-detail">
          <div className="form-section__head">
            <span className="form-section__icon form-section__icon--teal" aria-hidden="true">
              <WrenchIcon width={20} height={20} />
            </span>
            <div>
              <h3 className="form-section__title" id="section-detail">
                {t('addMachine.section.detail')}
              </h3>
              <p className="form-section__note">{t('addMachine.section.detailNote')}</p>
            </div>
          </div>
          <div className="form-grid">
            <FormField {...field('type', { required: true, onBlur: blur('type') })}>
              <option value="" disabled>
                {t('machineField.type.ph')}
              </option>
              {MACHINE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`machine.type.${type}`)}
                </option>
              ))}
            </FormField>
            <div className="form-grid form-grid--2">
              <FormField {...field('brand', { placeholder: t('machineField.brand.ph') })} />
              <FormField {...field('model', { placeholder: t('machineField.model.ph') })} />
            </div>
            <FormField {...moneyField('frpValue', { optional: true })} />

            <fieldset className="form-subgroup">
              <legend>{t('addMachine.numbers')}</legend>
              <div className="form-grid form-grid--2">
                <FormField
                  {...field('tesNo', {
                    placeholder: suggestedTes,
                    keepHint: true,
                    hint: (
                      <>
                        {t('machineField.tesNo.next', { tes: suggestedTes })}
                        <button
                          type="button"
                          className="form-hint-btn"
                          disabled={saving}
                          onClick={() => {
                            set('tesNo', suggestedTes)
                            setErrors((er) => ({ ...er, tesNo: null }))
                            document.getElementById('machine-tesNo')?.focus()
                          }}
                        >
                          {t('machineField.tesNo.use')}
                        </button>
                      </>
                    ),
                  })}
                />
                <FormField {...field('unitNo', { placeholder: t('machineField.unitNo.ph') })} />
                <FormField {...field('engineNo', { optional: true, placeholder: t('machineField.engineNo.ph') })} />
                <FormField {...field('serialNo', { optional: true, placeholder: t('machineField.serialNo.ph') })} />
              </div>
            </fieldset>
          </div>
        </section>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title={t(machine ? 'editMachine.discard' : 'addMachine.discard.title')}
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
