import { useEffect, useRef, useState } from 'react'
import SidePanel from '../../components/SidePanel'
import FormField from '../../components/FormField'
import ConfirmDialog from '../../components/ConfirmDialog'
import { RefreshIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { machineApi } from '../../api/machineApi'
import { customerApi } from '../../api/customerApi'
import { displayNameOf } from '../../utils/customers'
import { processApi } from '../../api/processApi'
import { processPriceFromRate } from '../../utils/agreementCharges'
import { machineHasRentalConflict, PROCESS_PRICE_INPUT, PROCESS_RATE_UNITS, processErrors } from '../../utils/processes'
import MachineSummary from './MachineSummary'
import RentalPeriodFields from '../../components/RentalPeriodFields'

export default function ProcessFormPanel({ process, onClose, onSaved }) {
  const { t } = useLanguage()
  const initial = { machineId: process?.machineId ?? '', customerId: process?.customerId ?? '', price: process?.price == null ? '' : Number(process.price).toFixed(2), rentalDate: process?.rentalDate ?? '', endDate: process?.endDate ?? '' }
  initial.processNumber = process?.processNumber ?? ''
  initial.rate = process?.rate == null ? '' : Number(process.rate).toFixed(2)
  initial.rateUnit = process?.rateUnit ?? ''
  const [values, setValues] = useState(initial)
  const calculatedPrice = processPriceFromRate(values)
  const price = calculatedPrice ?? values.price
  const [machines, setMachines] = useState([])
  const [customers, setCustomers] = useState([])
  const [rentals, setRentals] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  const [suggestedNumber, setSuggestedNumber] = useState('')
  const [numberError, setNumberError] = useState(false)
  const [numberRetry, setNumberRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState({})
  const [discard, setDiscard] = useState(false)
  const saving = useRef(false)
  const firstField = useRef(null)
  const dirty = Object.keys(initial).some((key) => values[key] !== initial[key])
  useEffect(() => {
    const controller = new AbortController()
    setNumberError(false)
    processApi.nextNumber(controller.signal)
      .then((number) => { if (!controller.signal.aborted) setSuggestedNumber(number) })
      .catch(() => { if (!controller.signal.aborted) setNumberError(true) })
    return () => controller.abort()
  }, [numberRetry])
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setLoading(true)
      setLoadError('')
      Promise.all([machineApi.list(controller.signal), customerApi.list(controller.signal), processApi.list(controller.signal)])
      .then(([machineRows, customerRows, processRows]) => {
        if (!controller.signal.aborted) {
          setMachines(machineRows)
          setCustomers(customerRows.filter((row) => row.status === 'enable'))
          setRentals(processRows)
          setValues((current) => machineHasRentalConflict(current.machineId, current, processRows, process?.id)
            ? { ...current, machineId: '' } : current)
        }
      }).catch(() => { if (!controller.signal.aborted) setLoadError(t('process.error.loadOptions')) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [retry, t, values.rentalDate, values.endDate, process?.id])
  const dateErrors = processErrors({ ...values, machineId: 'checking', price: '', customerId: '' })
  const periodReady = !['rentalDate', 'endDate'].some((key) => dateErrors[key])
  const conflicts = (machineId, period = values) => machineHasRentalConflict(machineId, period, rentals, process?.id)
  const optionConflicts = (machineId) => {
    const machine = machines.find((row) => row.id === machineId)
    return machine?.status === 'disable' || ['rented_out', 'checking', 'scrap'].includes(machine?.availability) || machineHasRentalConflict(machineId, values, rentals)
  }
  const close = () => { if (!saving.current) { if (dirty) setDiscard(true); else onClose() } }
  const changePeriod = (period) => {
    if (period.rentalDate !== values.rentalDate || period.endDate !== values.endDate) setLoading(true)
    setValues((current) => {
      const next = { ...current, ...period }
      if (conflicts(next.machineId, next)) next.machineId = ''
      return next
    })
    setFields({})
  }
  const change = (key) => (event) => {
    const value = event.target.value
    if ((key === 'price' || key === 'rate') && !PROCESS_PRICE_INPUT.test(value)) return
    if (key === 'machineId' && value && optionConflicts(value)) {
      setFields({ machineId: 'process.error.machineConflict' })
      return
    }
    if (['rentalDate', 'endDate'].includes(key) && value !== values[key]) setLoading(true)
    setValues((current) => {
      const next = { ...current, [key]: value }
      if (['rentalDate', 'endDate'].includes(key) && conflicts(next.machineId, next)) {
        next.machineId = ''
      }
      return next
    })
    setFields({})
  }
  const formatMoneyOnBlur = (key) => () => {
    setValues((current) => {
      if (!current[key]) return current
      return { ...current, [key]: Number(current[key]).toFixed(2) }
    })
  }
  const submit = async (event) => {
    event.preventDefault()
    if (saving.current || loading || loadError) return
    const payload = { ...values, price }
    const errors = processErrors(payload)
    if (conflicts(values.machineId)) errors.machineId = 'process.error.machineConflict'
    if (!values.customerId) errors.customerId = 'process.error.customer'
    setFields(errors)
    if (Object.keys(errors).length) {
      document.getElementById(`process-${Object.keys(errors)[0]}`)?.focus()
      return
    }
    saving.current = true
    setBusy(true)
    setError('')
    try {
      const saved = process ? await processApi.update(process.id, payload) : await processApi.create(payload)
      onSaved(saved)
    } catch (failure) {
      setError(failure.message)
      setFields(failure.fields || {})
      if (failure.status === 409 && failure.fields?.machineId === 'process.error.machineConflict') {
        setLoading(true)
        setValues((current) => ({ ...current, machineId: '' }))
        setRetry((n) => n + 1)
      }
    }
    finally { saving.current = false; setBusy(false) }
  }
  const machine = machines.find((row) => row.id === values.machineId) || (process?.machineId === values.machineId ? process.machine : null)
  return <SidePanel open title={t(process ? 'process.edit' : 'process.add')} icon={RefreshIcon} initialFocusRef={firstField} onRequestClose={close} actions={{
    onCancel: close, busy,
    save: { form: 'process-form', label: t('process.save'), busyLabel: t('employee.saving'), disabled: loading || Boolean(loadError) || Boolean(process && !dirty) },
  }}>
    <form id="process-form" onSubmit={submit} noValidate>
      <section className="form-section form-grid">
        {error && <p role="alert">{error}</p>}
        {loadError && <div role="alert"><p>{loadError}</p><button type="button" className="btn" onClick={() => { setLoading(true); setLoadError(''); setRetry((n) => n + 1) }}>{t('customer.retry')}</button></div>}

        <FormField ref={firstField} id="process-processNumber" label={t('process.id')} required maxLength={64}
          value={values.processNumber} onChange={change('processNumber')} disabled={busy}
          placeholder={suggestedNumber || 'P-00001'} error={fields.processNumber ? t(fields.processNumber) : ''}
          action={!numberError && suggestedNumber && (
            <button type="button" className="form-field__action" disabled={busy}
              onClick={() => {
                setValues((current) => ({ ...current, processNumber: suggestedNumber }))
                setFields((current) => ({ ...current, processNumber: undefined }))
                firstField.current?.focus()
              }}>
              Auto
            </button>
          )}
          keepHint hint={numberError ? <>
            {t('process.number.loadError')} <button type="button" className="form-hint-btn" disabled={busy}
              onPointerDown={(event) => event.preventDefault()} onClick={() => setNumberRetry((n) => n + 1)}>{t('customer.retry')}</button>
          </> : suggestedNumber && t('process.number.next', { number: suggestedNumber })} />
        <RentalPeriodFields idPrefix="process" rentalDate={values.rentalDate} endDate={values.endDate}
          onChange={changePeriod} disabled={busy} errors={fields} />
        <FormField id="process-machineId" label={t('process.selectMachine')} required value={values.machineId} onChange={change('machineId')} disabled={busy || loading || Boolean(loadError) || !periodReady} error={fields.machineId ? t(fields.machineId) : ''}
          placeholder={machine ? `${machine.unitNo} / ${machine.tesNo} - ${machine.brand} ${machine.model}` : t('process.selectMachine')}>
          <option value="">{t(loading ? 'process.loadingMachines' : 'process.selectMachine')}</option>
          {machines.filter((row) => !optionConflicts(row.id)).map((row) => <option key={row.id} value={row.id}>{row.unitNo} / {row.tesNo} - {row.brand} {row.model}</option>)}
        </FormField>
        <FormField id="process-customerId" label={t('process.customer')} required value={values.customerId} onChange={change('customerId')}
          disabled={busy || loading || Boolean(loadError)} error={fields.customerId ? t(fields.customerId) : ''}>
          <option value="">{t('process.selectCustomer')}</option>
          {process?.customerId && !customers.some((row) => row.id === process.customerId) &&
            <option value={process.customerId} disabled>{displayNameOf(process.customer || {}) || t('process.customer')} - {t('process.unavailable')}</option>}
          {customers.map((row) => <option key={row.id} value={row.id}>{displayNameOf(row)}{row.companyNo ? ` / ${row.companyNo}` : ''}</option>)}
        </FormField>
        <div className="form-grid form-grid--2">
          <FormField id="process-rate" label={t('process.rate')} optional prefix="RM" inputMode="decimal"
            placeholder="0.00" value={values.rate} onChange={change('rate')} onBlur={formatMoneyOnBlur('rate')}
            disabled={busy} error={fields.rate ? t(fields.rate) : ''} />
          <FormField id="process-rateUnit" label={t('process.rateUnit')} optional value={values.rateUnit}
            onChange={change('rateUnit')} disabled={busy} error={fields.rateUnit ? t(fields.rateUnit) : ''}>
            <option value="">{t('process.selectRateUnit')}</option>
            {PROCESS_RATE_UNITS.map((unit) => <option key={unit} value={unit}>{t(`process.rateUnit.${unit}`)}</option>)}
          </FormField>
        </div>
        <FormField id="process-price" label={t('process.price')} optional={calculatedPrice === null} prefix="RM" type="text" inputMode="decimal"
          placeholder="0.00" value={price} readOnly={calculatedPrice !== null} disabled={busy}
          onChange={change('price')} onBlur={calculatedPrice === null ? formatMoneyOnBlur('price') : undefined}
          error={fields.price ? t(fields.price) : ''} />
      </section>
      <MachineSummary machine={machine} />
    </form>
    <ConfirmDialog open={discard} title={t('process.discard.title')} text={t('form.discard.text')} keepLabel={t('form.discard.keep')} confirmLabel={t('form.discard.confirm')} onKeep={() => setDiscard(false)} onConfirm={onClose} />
  </SidePanel>
}
