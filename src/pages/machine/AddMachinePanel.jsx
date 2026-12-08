import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ConfirmDialog from '../../components/ConfirmDialog'
import FormField from '../../components/FormField'
import RentalDateField from '../../components/RentalDateField'
import SegmentedField from '../../components/SegmentedField'
import SidePanel from '../../components/SidePanel'
import Toast from '../../components/Toast'
import { AlertIcon, MachineIcon, PlusIcon, TagIcon } from '../../components/icons'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { machineApi } from '../../api/machineApi'
import { machineOptionApi } from '../../api/machineOptionApi'
import { MACHINE_REQUIRED, MACHINE_LIMITS, MACHINE_MONEY as MONEY, MACHINE_NUMBER_PREFIX, MACHINE_PREFIX_LIMIT, machineChanged, machineMoney as money, machinePayload, machineProblem, machineValues, moneyNumber as toNumber, nextMachineNumber } from '../../utils/machines'
import { readCustomTypes } from '../../utils/customMachineTypes'
import { machineOptionNames, machineTypeLabel } from '../../utils/machineOptions'
import { canAccess } from '../../utils/permissions'
import AddMachineOption from './AddMachineOption'
import '../../styles/Form.css'

const EMPTY = machineValues()
const FIELD_ORDER = ['tesNo', 'unitNo', 'type', 'brand', 'model', 'frpValue', 'engineNo', 'serialNo', 'supplier', 'purchaseDate', 'condition', 'cost']

// "Add Machine" form in a right-side panel (same behaviour as Add Customer).
// A field is checked when you leave it and everything when you press Save.
// No and Unit No must not already belong to another machine.
export default function AddMachinePanel({ open, machines, machine, onClose, onSaved }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const canAddOption = canAccess(user, 'machine', 'create')
  const canDeleteOption = canAccess(user, 'machine', 'delete')
  const [inputValues, setValues] = useState(() => machineValues(machine))
  const [prefixInput, setPrefixInput] = useState(null)
  const [savedPrefix, setSavedPrefix] = useState(null)
  const [prefixError, setPrefixError] = useState(false)
  const [prefixToast, setPrefixToast] = useState('')
  const hidePrefixToast = useCallback(() => setPrefixToast(''), [])
  const [savingPrefix, setSavingPrefix] = useState(false)
  const [autoNumber, setAutoNumber] = useState(false)
  const prefix = prefixInput ?? savedPrefix ?? MACHINE_NUMBER_PREFIX
  const initialAvailability = ['checking', 'scrap'].includes(machine?.availability) ? machine.availability : 'in_stock'
  const [availability, setAvailability] = useState(initialAvailability)
  const [legacyTypes] = useState(readCustomTypes)
  const [options, setOptions] = useState([])
  const [addingOption, setAddingOption] = useState('')
  const [optionsError, setOptionsError] = useState(false)
  const [optionsLoaded, setOptionsLoaded] = useState(false)
  const [optionsLoading, setOptionsLoading] = useState(false)
  const [optionsRetry, setOptionsRetry] = useState(0)
  const [optionAdded, setOptionAdded] = useState('')
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const savingRef = useRef(false)
  const [showSummary, setShowSummary] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [summaryRequest, setSummaryRequest] = useState(0)
  const firstFieldRef = useRef(null)
  const summaryRef = useRef(null)
  const [numberSuggestion, setNumberSuggestion] = useState(null)
  const prefixRequest = useRef(null)

  useEffect(() => {
    if (!open || machine) return
    const controller = new AbortController()
    prefixRequest.current = controller
    machineOptionApi.defaultPrefix(controller.signal)
      .then((value) => { if (!controller.signal.aborted) setSavedPrefix(value) })
      .catch(() => {})
    return () => controller.abort()
  }, [open, machine])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setOptionsError(false)
      setOptionsLoading(true)
      machineOptionApi.list(controller.signal)
        .then((rows) => { if (!controller.signal.aborted) { setOptions(rows); setOptionsLoaded(true) } })
        .catch(() => { if (!controller.signal.aborted) setOptionsError(true) })
        .finally(() => { if (!controller.signal.aborted) setOptionsLoading(false) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [open, optionsRetry])

  useEffect(() => {
    if (!open || machine) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      machineApi.nextTesNo(controller.signal, prefix)
        .then((number) => { if (!controller.signal.aborted) setNumberSuggestion({ prefix, number }) })
        .catch(() => {}) // Saving still checks uniqueness if the suggestion is unavailable.
    }, 150)
    return () => { clearTimeout(timer); controller.abort() }
  }, [open, machine, prefix])

  // After a failed Save, move focus to the summary so it is read out first
  useEffect(() => {
    if (summaryRequest) summaryRef.current?.focus()
  }, [summaryRequest])

  const suggestedTes = machine ? '' : numberSuggestion?.prefix === prefix
    ? numberSuggestion.number : nextMachineNumber(machines.map((row) => row.tesNo), prefix)
  const values = autoNumber ? { ...inputValues, tesNo: suggestedTes } : inputValues
  const useAutoNumber = () => {
    setAutoNumber(true)
    setErrors((current) => ({ ...current, tesNo: null }))
  }
  const savePrefix = async () => {
    if (savingRef.current) return
    prefixRequest.current?.abort()
    savingRef.current = true
    setSavingPrefix(true)
    setPrefixError(false)
    try {
      const saved = await machineOptionApi.saveDefaultPrefix(prefix)
      setSavedPrefix(saved)
      setPrefixInput(null)
      setPrefixToast(t('machineField.tesNo.prefixSaved'))
    } catch {
      setPrefixError(true)
    } finally {
      savingRef.current = false
      setSavingPrefix(false)
    }
  }

  const problemWith = (name, value) => machineProblem(name, value, machines, machine?.id)
  const optionNames = (kind, includeCurrent = true) => machineOptionNames(kind, options,
    optionsLoaded ? [] : machines, includeCurrent ? values[kind] : '', optionsLoaded ? [] : legacyTypes)
  const deleteOption = async (name) => {
    const kind = addingOption
    const saved = await machineOptionApi.remove(kind, name)
    setOptions(saved)
    setValues((current) => current[kind].toLowerCase() === name.toLowerCase() ? { ...current, [kind]: '' } : current)
  }
  const addOptions = async (list) => {
    const kind = addingOption
    const names = list.map(({ en }) => en)
    const saved = await machineOptionApi.add(kind, names)
    setOptions(saved)
    const first = saved.find((row) => row.kind === kind && row.name.toLowerCase() === names[0].toLowerCase())?.name || names[0]
    set(kind, first)
    setErrors((er) => ({ ...er, [kind]: null }))
    setAddingOption('')
    setOptionAdded(t('machineOption.added', { name: first }))
    document.getElementById(`machine-${kind}`)?.focus()
  }
  const hasChanges = machine ? machineChanged(values, machineValues(machine)) || availability !== initialAvailability : true

  const dirty = machine ? hasChanges : FIELD_ORDER.some((k) => k !== 'condition' && values[k].trim()) || values.condition !== EMPTY.condition
  const errorKeys = FIELD_ORDER.filter((k) => errors[k])

  const reset = () => {
    setAddingOption('')
    setValues(EMPTY)
    setAvailability(initialAvailability)
    setErrors({})
    setSaveError(false)
    setShowSummary(false)
    setConfirmOpen(false)
    setNumberSuggestion(null)
    setPrefixInput(null)
    setPrefixError(false)
    setPrefixToast('')
    setAutoNumber(false)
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
    if (name === 'tesNo') setAutoNumber(false)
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
      await onSaved({ ...machinePayload(values), ...(machine ? { availability } : { tesNoPrefix: prefix }) })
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

  const optionField = (kind) => <FormField {...field(kind, {
    disabled: saving || optionsLoading || !optionsLoaded || optionsError,
    action: (canAddOption || canDeleteOption) && <button type="button" className="form-field__action"
      aria-label={t(canAddOption ? 'machineOption.add' : 'machineOption.manage', { field: t(`machineField.${kind}`) })}
      data-tooltip={t(canAddOption ? 'machineOption.add' : 'machineOption.manage', { field: t(`machineField.${kind}`) })} aria-expanded={addingOption === kind}
      disabled={saving} onClick={() => { setAddingOption(kind); setOptionsLoading(true); setOptionsRetry((n) => n + 1) }}>
      {canAddOption ? <PlusIcon width={20} height={20} /> : <TagIcon width={20} height={20} />}
    </button>,
  })}>
    <option value="" disabled>{t(`machineField.${kind}.ph`)}</option>
    {optionNames(kind).map((name) => <option key={name} value={name} disabled={optionsLoaded && !optionNames(kind, false).includes(name)}>{kind === 'type' ? machineTypeLabel(name) : name}</option>)}
  </FormField>

  return (<>
    <SidePanel
      open={open}
      title={machine ? t('editMachine.title', { unit: machine.unitNo }) : t('addMachine.title')}
      icon={MachineIcon}
      headerAction={!machine && <div className="machine-prefix">
        <label htmlFor="machine-no-prefix">{t('machineField.tesNo.prefix')}</label>
        <div className="machine-prefix__controls">
          <input id="machine-no-prefix" value={prefix} maxLength={MACHINE_PREFIX_LIMIT}
            autoComplete="off" spellCheck={false} disabled={saving || savingPrefix} onChange={(event) => {
              setPrefixInput(event.target.value.toUpperCase().replace(/[^A-Z-]/g, '').replace(/^-+/, '').slice(0, MACHINE_PREFIX_LIMIT))
              setPrefixError(false)
              useAutoNumber()
            }} />
          <button type="button" className="btn machine-prefix__save" aria-label={t('machineField.tesNo.savePrefix')}
            disabled={saving || savingPrefix || prefixInput === null || prefix === savedPrefix}
            onClick={savePrefix}>{t(savingPrefix ? 'customer.saving' : 'machineField.tesNo.savePrefix')}</button>
        </div>
      </div>}
      onRequestClose={requestClose}
      initialFocusRef={firstFieldRef}
      actions={{
        onCancel: requestClose,
        busy: saving,
        save: { form: 'add-machine-form', label: t(machine ? 'editMachine.save' : 'addMachine.save'), busyLabel: t('machine.saving'), disabled: !hasChanges || savingPrefix },
      }}
    >
      <form id="add-machine-form" onSubmit={submit} noValidate aria-busy={saving}>
        {prefixError && <p className="form-summary" role="alert">{t('machineField.tesNo.prefixError')}</p>}
        {optionsError && <div className="form-summary" role="alert">{t('machineOption.loadError')} <button type="button" className="btn" onClick={() => setOptionsRetry((n) => n + 1)}>{t('customer.retry')}</button></div>}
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

        <section className="form-section form-grid" aria-label={t('addMachine.section.detail')}>
          <div className="form-grid form-grid--2">
            <FormField
              ref={firstFieldRef}
              {...field('tesNo', {
                placeholder: suggestedTes || undefined,
                keepHint: true,
                hint: !machine && t('machineField.tesNo.next', { tes: suggestedTes }),
                action: !machine && (
                  <button
                    type="button"
                    className="form-field__action"
                    disabled={saving}
                    onClick={() => {
                      useAutoNumber()
                      firstFieldRef.current?.focus()
                    }}
                  >
                    Auto
                  </button>
                ),
              })}
            />
            <FormField {...field('unitNo', { placeholder: t('machineField.unitNo.ph') })} />
            {optionField('type')}
            {optionField('brand')}
            {optionField('model')}
            {addingOption && (canAddOption || canDeleteOption) && <AddMachineOption
              kind={addingOption}
              options={optionNames(addingOption, false)}
              loading={optionsLoading}
              loadError={optionsError}
              onRetry={() => { setOptionsLoading(true); setOptionsRetry((n) => n + 1) }}
              existingNames={new Set(optionNames(addingOption, false).flatMap((name) => [name.toLowerCase(), (addingOption === 'type' ? machineTypeLabel(name) : name).toLowerCase()]))}
              onAdd={canAddOption ? addOptions : undefined}
              onDelete={canDeleteOption ? deleteOption : undefined}
              onCancel={() => { setAddingOption(''); document.getElementById(`machine-${addingOption}`)?.focus() }}
            />}
            <p className="visually-hidden" role="status">{optionAdded}</p>
            <FormField {...moneyField('frpValue', { optional: true })} />
            <FormField {...field('engineNo', { optional: true, placeholder: t('machineField.engineNo.ph') })} />
            <FormField {...field('serialNo', { optional: true, placeholder: t('machineField.serialNo.ph') })} />
          </div>
          {machine && <SegmentedField
            name="availability"
            disabled={saving || machine.availability === 'rented_out'}
            hint={machine.availability === 'rented_out' ? t('machine.availability.rentedHint') : undefined}
            label={t('machine.availability')}
            value={availability}
            onChange={setAvailability}
            options={[
              { value: 'in_stock', label: t(machine.availability === 'rented_out' ? 'machine.availability.rented_out' : 'machine.availability.in_stock'), tone: machine.availability === 'rented_out' ? 'blue' : 'green' },
              { value: 'checking', label: t('machine.availability.checking'), tone: 'orange' },
              { value: 'scrap', label: t('machine.availability.scrap'), tone: 'red' },
            ]}
          />}
          <div className="form-subgroup form-grid">
            <FormField {...field('supplier', { placeholder: t('machineField.supplier.ph') })} />
            <RentalDateField {...field('purchaseDate', { optional: true })} />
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
    {open && createPortal(<Toast message={prefixToast} onDone={hidePrefixToast} />, document.body)}
  </>)
}
