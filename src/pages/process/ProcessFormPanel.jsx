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
import { machineHasRentalConflict, processErrors, rentalPrice } from '../../utils/processes'
import MachineSummary from './MachineSummary'

export default function ProcessFormPanel({ process, onClose, onSaved }) {
  const { t } = useLanguage()
  const initial = { machineId: process?.machineId ?? '', customerId: process?.customerId ?? '', price: process?.price == null ? '' : String(process.price), rentalDate: process?.rentalDate ?? '', endDate: process?.endDate ?? '', rentalTime: process?.rentalTime ?? '', returnTime: process?.returnTime ?? '' }
  const [values, setValues] = useState(initial)
  const [machines, setMachines] = useState([])
  const [customers, setCustomers] = useState([])
  const [rentals, setRentals] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState({})
  const [discard, setDiscard] = useState(false)
  const saving = useRef(false)
  const firstField = useRef(null)
  const dirty = Object.keys(initial).some((key) => values[key] !== initial[key])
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
            ? { ...current, machineId: '', price: '' } : current)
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
    const availability = machines.find((row) => row.id === machineId)?.availability
    return ['rented_out', 'pending'].includes(availability) || machineHasRentalConflict(machineId, values, rentals)
  }
  const close = () => { if (!saving.current) { if (dirty) setDiscard(true); else onClose() } }
  const change = (key) => (event) => {
    const value = event.target.value
    if (key === 'machineId' && value && optionConflicts(value)) {
      setFields({ machineId: 'process.error.machineConflict' })
      return
    }
    if (['rentalDate', 'endDate'].includes(key) && value !== values[key]) setLoading(true)
    setValues((current) => {
      const next = { ...current, [key]: value }
      if (['rentalDate', 'endDate'].includes(key) && conflicts(next.machineId, next)) {
        next.machineId = ''
        next.price = ''
      }
      if (['machineId', 'rentalDate', 'endDate'].includes(key)) {
        const selected = machines.find((row) => row.id === next.machineId) || (process?.machineId === next.machineId ? process.machine : null)
        next.price = rentalPrice(selected?.pricePerMonth, next.rentalDate, next.endDate) ?? ''
      }
      return next
    })
    setFields({})
  }
  const submit = async (event) => {
    event.preventDefault()
    if (saving.current || loading || loadError) return
    const errors = processErrors(values)
    if (conflicts(values.machineId)) errors.machineId = 'process.error.machineConflict'
    setFields(errors)
    if (Object.keys(errors).length) {
      document.getElementById(`process-${Object.keys(errors)[0]}`)?.focus()
      return
    }
    saving.current = true
    setBusy(true)
    setError('')
    try {
      const saved = process ? await processApi.update(process.id, values) : await processApi.create(values)
      onSaved(saved)
    } catch (failure) {
      setError(failure.message)
      setFields(failure.fields || {})
      if (failure.status === 409 && failure.fields?.machineId === 'process.error.machineConflict') {
        setLoading(true)
        setValues((current) => ({ ...current, machineId: '', price: '' }))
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

        <div className="form-grid form-grid--2">
          <FormField ref={firstField} id="process-rentalDate" label={t('process.rentalDate')} type="date" required min="1000-01-01" max="9999-12-31" value={values.rentalDate} onChange={change('rentalDate')} disabled={busy} error={fields.rentalDate ? t(fields.rentalDate) : ''} />
          <FormField id="process-endDate" label={t('process.endDate')} type="date" optional min={values.rentalDate || '1000-01-01'} max="9999-12-31" value={values.endDate} onChange={change('endDate')} disabled={busy} error={fields.endDate ? t(fields.endDate) : ''} />
        </div>
        <div className="form-grid form-grid--2">
          <FormField id="process-rentalTime" label={t('process.rentalTime')} type="time" optional value={values.rentalTime} onChange={change('rentalTime')} disabled={busy} error={fields.rentalTime ? t(fields.rentalTime) : ''} />
          <FormField id="process-returnTime" label={t('process.returnTime')} type="time" optional value={values.returnTime} onChange={change('returnTime')} disabled={busy} error={fields.returnTime ? t(fields.returnTime) : ''} />
        </div>
        <FormField id="process-machineId" label={t('process.selectMachine')} required value={values.machineId} onChange={change('machineId')} disabled={busy || loading || Boolean(loadError) || !periodReady} error={fields.machineId ? t(fields.machineId) : ''}>
          <option value="">{t(loading ? 'process.loadingMachines' : 'process.selectMachine')}</option>
          {process && !machines.some((row) => row.id === process.machineId) && <option value={process.machineId} disabled>{process.machine?.unitNo} - {t('process.unavailable')}</option>}
          {machines.map((row) => <option key={row.id} value={row.id} disabled={optionConflicts(row.id)}>{row.unitNo} / {row.tesNo} - {row.brand} {row.model}{optionConflicts(row.id) ? ` - ${t('process.machineBooked')}` : ''}</option>)}
        </FormField>
        <FormField id="process-customerId" label={t('process.customer')} optional value={values.customerId} onChange={change('customerId')}
          disabled={busy || loading || Boolean(loadError)} error={fields.customerId ? t(fields.customerId) : ''}>
          <option value="">{t('process.selectCustomer')}</option>
          {process?.customerId && !customers.some((row) => row.id === process.customerId) &&
            <option value={process.customerId} disabled>{displayNameOf(process.customer || {}) || t('process.customer')} - {t('process.unavailable')}</option>}
          {customers.map((row) => <option key={row.id} value={row.id}>{displayNameOf(row)}{row.companyNo ? ` / ${row.companyNo}` : ''}</option>)}
        </FormField>
        <FormField id="process-price" label={t('process.price')} optional prefix="RM" type="number" inputMode="decimal" min="0" max="9999999999.99" step="0.01"
          hint={t(machine?.pricePerMonth == null ? 'process.price.noMonthlyRate' : 'process.price.calculation')}
          placeholder="0.00" value={values.price} onChange={change('price')} disabled={busy} error={fields.price ? t(fields.price) : ''} />
      </section>
      <MachineSummary machine={machine} />
    </form>
    <ConfirmDialog open={discard} title={t('form.discard.title')} text={t('form.discard.text')} keepLabel={t('form.discard.keep')} confirmLabel={t('form.discard.confirm')} onKeep={() => setDiscard(false)} onConfirm={onClose} />
  </SidePanel>
}
