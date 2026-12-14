import { useEffect, useId, useRef, useState } from 'react'
import { machineApi } from '../../api/machineApi'
import DataTable from '../../components/DataTable'
import DateRangePicker, { presetRange } from '../../components/DateRangePicker'
import ConfirmDialog from '../../components/ConfirmDialog'
import FormField from '../../components/FormField'
import RentalDateField from '../../components/RentalDateField'
import RowActions from '../../components/RowActions'
import Toast from '../../components/Toast'
import { PencilIcon, TrashIcon } from '../../components/icons'
import { useAuth } from '../../contexts/AuthContext'
import { useLanguage } from '../../contexts/LanguageContext'
import { formatDate, validDateOnly } from '../../utils/dates'
import { canAccess } from '../../utils/permissions'
import { malaysiaDate } from '../../utils/processAgreements'

function ServiceForm({ record, busy, error, onSave, onCancel }) {
  const { t } = useLanguage()
  const id = useId()
  const [date, setDate] = useState(() => record.date ?? malaysiaDate())
  const [remark, setRemark] = useState(record.remark ?? '')
  const canSave = validDateOnly(date) && Boolean(remark.trim())

  return <form className="machine-service-form" onSubmit={(event) => {
    event.preventDefault()
    if (canSave && !busy) onSave({ date, remark: remark.trim() })
  }}>
    <RentalDateField id={`${id}-date`} label={t('machine.service.date')} value={date}
      min="1000-01-01" disabled={busy} required onChange={(event) => setDate(event.target.value)} />
    <FormField id={`${id}-remark`} label={t('machine.service.remark')} value={remark}
      multiline maxLength={1000} required disabled={busy} onChange={(event) => setRemark(event.target.value)} />
    <div className="machine-service-form__actions">
      <button type="button" className="btn" disabled={busy} onClick={onCancel}>{t('form.cancel')}</button>
      <button type="submit" className="btn btn--primary" disabled={!canSave || busy}>
        {t(busy ? 'machine.service.saving' : 'editCustomer.save')}
      </button>
      {error && <span role="alert">{error}</span>}
    </div>
  </form>
}

export default function MachinePastServices({ machineId }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const canEdit = canAccess(user, 'machine', 'edit')
  const canDelete = canAccess(user, 'machine', 'delete')
  const [records, setRecords] = useState([])
  const [sort, setSort] = useState({ key: 'date', dir: -1 })
  const [period, setPeriod] = useState(() => ({ ...presetRange('all', malaysiaDate()), preset: 'all' }))
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [mutationError, setMutationError] = useState('')
  const [toast, setToast] = useState('')
  const pending = useRef(false)

  const mutate = async (operation, errorKey) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setMutationError('')
    try {
      await operation()
    } catch {
      setMutationError(t(errorKey))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  const save = (values) => mutate(async () => {
    const record = await machineApi.updateServiceRecord(machineId, editing.id, values)
    setRecords((current) => current.map((entry) => entry.id === editing.id ? record : entry))
    setEditing(null)
    setToast(t('machine.service.saved'))
  }, 'machine.service.saveError')

  const remove = () => mutate(async () => {
    await machineApi.removeServiceRecord(machineId, deleting.id)
    setRecords((current) => current.filter(({ id }) => id !== deleting.id))
    setEditing((current) => current?.id === deleting.id ? null : current)
    setDeleting(null)
    setToast(t('machine.service.deleted'))
  }, 'machine.service.deleteError')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    machineApi.serviceHistory(machineId, signal)
      .then((history) => { if (!signal.aborted) setRecords(history) })
      .catch(() => { if (!signal.aborted) setLoadError(true) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [machineId, retry])

  const columns = [
    { key: 'date', label: t('machine.service.date'), className: 'machine-service-date', sortable: true,
      render: (record) => <time dateTime={record.date}>{formatDate(record.date)}</time> },
    { key: 'remark', label: t('machine.service.remark'), className: 'machine-service-remark keep-case', sortable: true },
    ...(canEdit || canDelete ? [{ key: 'action', label: t('table.action'), className: 'action-col', render: (record) =>
      <RowActions label={formatDate(record.date)} actions={[
        canEdit && { label: t('row.edit'), icon: PencilIcon, disabled: busy, onClick: () => { setMutationError(''); setEditing(record) } },
        canDelete && { label: t('row.delete'), icon: TrashIcon, danger: true, disabled: busy,
          onClick: () => { setMutationError(''); setDeleting(record) } },
      ].filter(Boolean)} />,
    }] : []),
  ]
  const visibleRecords = period.preset === 'all' ? records
    : records.filter((record) => record.date >= period.from && record.date <= period.to)
  const sortedRecords = [...visibleRecords].sort((a, b) => sort.dir * a[sort.key].localeCompare(b[sort.key]))
  const sortBy = (key) => setSort((current) => ({
    key,
    dir: current.key === key ? -current.dir : 1,
  }))

  return <div className="side-panel__body machine-service-history">
    <div className="machine-service-history__toolbar">
      <DateRangePicker value={period} onChange={setPeriod} today={malaysiaDate()} allowAll
        label={t('machine.service.date')} disabled={loading || loadError} />
    </div>
    {editing && canEdit && <ServiceForm key={editing.id} record={editing} busy={busy} error={deleting ? '' : mutationError}
      onSave={save} onCancel={() => { setEditing(null); setMutationError('') }} />}
    {loading && <p role="status">{t('machine.service.loading')}</p>}
    {loadError && <div>
      <p role="alert">{t('machine.service.loadError')}</p>
      <button type="button" className="btn" onClick={() => {
        setLoading(true)
        setLoadError(false)
        setRetry((attempt) => attempt + 1)
      }}>{t('customer.retry')}</button>
    </div>}
    {!loading && !loadError && <>
      <DataTable columns={columns} rows={sortedRecords} sort={sort} onSort={sortBy} />
      {!visibleRecords.length && <p>{t(records.length ? 'machine.service.noDateMatches' : 'machine.service.empty')}</p>}
    </>}
    <ConfirmDialog open={Boolean(deleting && canDelete)} icon={TrashIcon} confirmIcon={TrashIcon}
      title={t('machine.service.deleteTitle')} text={t('machine.service.deleteText')}
      keepLabel={t('form.cancel')} confirmLabel={t('row.delete')} busy={busy}
      onKeep={() => { setDeleting(null); setMutationError('') }} onConfirm={remove}>
      {mutationError && <p role="alert">{mutationError}</p>}
    </ConfirmDialog>
    <Toast message={toast} onDone={() => setToast('')} />
  </div>
}
