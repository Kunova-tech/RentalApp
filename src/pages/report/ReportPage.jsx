import { useEffect, useRef, useState } from 'react'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import { Clip } from '../../components/TableCells'
import RowActions from '../../components/RowActions'
import FilterPill from '../../components/FilterPill'
import ConfirmDialog from '../../components/ConfirmDialog'
import Toast from '../../components/Toast'
import { CalendarIcon, ChartIcon, FileCheckIcon, TrashIcon, UserIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTableState } from '../../hooks/useTableState'
import { displayNameOf } from '../../utils/customers'
import { reportApi } from '../../api/reportApi'
import '../../styles/ReportPage.css'

const SEARCH_FIELDS = ['unitNo', 'tesNo', 'machineLabel', 'customerLabel', 'customerName', 'rentalDate', 'endDate', 'employeeLabel', 'deletedByLabel']

// Dates as YYYY-MM-DD in this computer's time zone
const dayKey = (date) => {
  const d = new Date(date)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const shiftDay = (key, days) => {
  const [y, m, d] = key.split('-').map(Number)
  return dayKey(new Date(y, m - 1, d + days))
}
const parseDay = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}
// Monday of the week the day is in
const weekStart = (key) => shiftDay(key, -((parseDay(key).getDay() + 6) % 7))

// A daily log for the boss: what was submitted on a day (or this week), by whom,
// with the day's key figures on top
export default function ReportPage() {
  const { t, lang } = useLanguage()
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [toast, setToast] = useState('')
  // Which records to show: one day, or the week up to today
  const [period, setPeriod] = useState(() => ({ kind: 'day', day: dayKey(new Date()) }))
  const saving = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    // Let StrictMode finish its initial cleanup before starting the request.
    const timer = setTimeout(() => {
      reportApi.list(controller.signal).then((rows) => {
        if (!controller.signal.aborted) setReports(rows)
      }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message) })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [retry])
  const remove = async () => {
    if (!deleting || saving.current) return
    saving.current = true
    setBusy(true)
    setDeleteError('')
    try {
      const updated = await reportApi.remove(deleting.id)
      setReports((rows) => rows.map((row) => row.id === updated.id ? updated : row))
      setDeleting(null)
      setToast(t('report.deleted'))
    } catch { setDeleteError(t('report.error.delete')) }
    finally { saving.current = false; setBusy(false) }
  }

  const today = dayKey(new Date())
  const yesterday = shiftDay(today, -1)
  const from = period.kind === 'week' ? weekStart(today) : period.day
  const to = period.kind === 'week' ? today : period.day
  const choice = period.kind === 'week' ? 'week' : period.day === today ? 'today' : period.day === yesterday ? 'yesterday' : 'date'

  const rows = reports.map((row) => ({ ...row, unitNo: row.machine?.unitNo ?? '', tesNo: row.machine?.tesNo ?? '',
    machineLabel: [row.machine?.brand, row.machine?.model].filter(Boolean).join(' '),
    customerLabel: row.customer ? displayNameOf(row.customer) : '', customerName: row.customer?.name ?? '',
    recordState: row.deletedAt ? 'deleted' : 'active',
    // Who submitted the process: filled in once the server records it
    employeeLabel: row.createdBy?.name || '',
    deletedByLabel: row.deletedBy?.name || '',
    day: row.createdAt ? dayKey(row.createdAt) : '',
  })).filter((row) => row.day >= from && row.day <= to)
  const employees = [...new Set(rows.map((row) => row.employeeLabel).filter(Boolean))].sort()
  const table = useTableState({ rows, searchFields: SEARCH_FIELDS, filterKeys: ['employeeLabel', 'recordState'], initialSort: { key: 'createdAt', dir: 1 } })

  const locale = lang === 'zh' ? 'zh-MY' : 'en-GB'
  const dateText = (date) => date.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })
  const dayText = (key) => key ? dateText(parseDay(key)) : ''
  const timeText = (value) => new Date(value).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
  const money = (value) => value.toLocaleString('en-MY', { style: 'currency', currency: 'MYR' })
  const periodText = from === to ? dayText(from) : `${dayText(from)} – ${dayText(to)}`

  // Key figures for what is shown (deleted records do not count)
  const live = table.list.filter((row) => !row.deletedAt)
  const figures = [
    { label: t('report.stat.machines'), value: live.length },
    { label: t('report.stat.amount'), value: money(live.reduce((sum, row) => sum + (row.price ?? 0), 0)) },
    { label: t('report.stat.customers'), value: new Set(live.map((row) => row.customerId || row.customerLabel).filter(Boolean)).size },
    { label: t('report.stat.employees'), value: new Set(live.map((row) => row.employeeLabel).filter(Boolean)).size || '—' },
  ]

  const columns = [
    { key: 'createdAt', label: t('report.time'), sortable: true, render: (row) => row.createdAt
      ? <div className="report-cell">
        <time dateTime={row.createdAt}>{timeText(row.createdAt)}</time>
        {from !== to && <span className="sub">{dayText(row.day)}</span>}
      </div>
      : <Clip text="" /> },
    { key: 'employeeLabel', label: t('report.employee'), sortable: true, render: (row) => <Clip text={row.employeeLabel} /> },
    { key: 'unitNo', label: t('report.machine'), sortable: true, render: (row) => <div className="report-cell">
      <Clip text={row.unitNo} />
      <span className="sub"><Clip text={[row.tesNo, row.machineLabel].filter(Boolean).join(' · ')} /></span>
      {row.deletedAt && <span className="sub report-deleted-note">
        {row.deletedByLabel
          ? t('report.deletedByLine', { name: row.deletedByLabel, time: timeText(row.deletedAt) })
          : t('report.deletedLine', { time: timeText(row.deletedAt) })}
      </span>}
    </div> },
    { key: 'customerLabel', label: t('process.customer'), sortable: true, priority: 'p2', render: (row) => <Clip text={row.customerLabel} /> },
    { key: 'rentalDate', label: t('report.rentFrom'), sortable: true, priority: 'p3', render: (row) => <div className="report-cell">
      <span className="report-date">{dayText(row.rentalDate) || '—'}</span>
      <span className="sub">{row.endDate ? t('report.returnBy', { date: dayText(row.endDate) }) : t('report.returnNotSet')}</span>
    </div> },
    { key: 'price', label: t('report.rentalAmount'), sortable: true, align: 'right', render: (row) => row.price == null ? <Clip text="" /> : <span className="report-amount">{money(row.price)}</span> },
    { key: 'recordState', label: t('report.recordStatus'), sortable: true, priority: 'p2', render: (row) => <span className={`badge badge--dot ${row.deletedAt ? 'badge--grey report-state--deleted' : 'badge--green'}`}>
      {t(row.deletedAt ? 'report.recordDeleted' : 'report.recordActive')}
    </span> },
    { key: 'action', label: t('table.action'), className: 'action-col', render: (row) => row.deletedAt ? null : <RowActions label={row.unitNo} actions={[
      { label: t('row.delete'), icon: TrashIcon, danger: true, onClick: () => { if (!saving.current) { setDeleteError(''); setDeleting(row) } } },
    ]} /> },
  ]

  const choices = [
    { value: 'today', label: t('report.today'), pick: () => setPeriod({ kind: 'day', day: today }) },
    { value: 'yesterday', label: t('report.yesterday'), pick: () => setPeriod({ kind: 'day', day: yesterday }) },
    { value: 'week', label: t('report.thisWeek'), pick: () => setPeriod({ kind: 'week' }) },
  ]
  const periodPicker = <>
    <div className="report-period-switch" role="group" aria-label={t('report.period')}>
      {choices.map((c) => <button key={c.value} type="button" aria-pressed={choice === c.value}
        className={choice === c.value ? 'is-on' : ''} onClick={() => { c.pick(); table.setPage(1) }}>{c.label}</button>)}
    </div>
    {/* The chosen day or week; the calendar picks any other day */}
    <label className={`report-date-pick${choice === 'date' ? ' is-on' : ''}`}>
      <CalendarIcon width={17} height={17} aria-hidden="true" />
      <span>{periodText}</span>
      <input type="date" aria-label={t('report.pickDate')} title={t('report.pickDate')} max={today}
        value={period.kind === 'day' ? period.day : ''}
        onChange={(event) => { if (event.target.value) { setPeriod({ kind: 'day', day: event.target.value }); table.setPage(1) } }} />
    </label>
  </>

  const emptyTitle = period.kind === 'week' ? t('report.emptyWeek') : t('report.emptyDay', { date: periodText })

  return <div className="report-page">
    <TableCard table={table} label={t('nav.report')} loading={loading} loadingText={t('report.loading')} loadError={error}
      onRetry={() => { setError(''); setLoading(true); setRetry((n) => n + 1) }}
      search={{ placeholder: t('report.search'), label: t('report.search') }} count={(count) => t('report.count', { count })}
      filters={<>
        {periodPicker}
        {employees.length > 0 && <FilterPill icon={UserIcon} label={t('report.employee')} {...table.filter('employeeLabel', employees)} />}
        <FilterPill icon={FileCheckIcon} label={t('report.recordStatus')} {...table.filter('recordState', ['active', 'deleted'], (value) => t(value === 'deleted' ? 'report.recordDeleted' : 'report.recordActive'))} />
      </>}
      summary={<dl className="report-figures">
        {figures.map((f) => <div key={f.label} className="report-figure"><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
      </dl>}
      empty={{ icon: ChartIcon, title: emptyTitle, text: t('report.emptyDayText') }} filterEmpty={{ title: t('report.empty') }}>
      <DataTable columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} rowClassName={(row) => row.deletedAt ? 'report-row--deleted' : ''} />
    </TableCard>
    <ConfirmDialog open={Boolean(deleting)} icon={TrashIcon} confirmIcon={TrashIcon} title={t('report.deleteTitle')} text={t('report.deleteText')}
      keepLabel={t('form.cancel')} confirmLabel={t(busy ? 'process.deleting' : 'row.delete')} busy={busy} onKeep={() => setDeleting(null)} onConfirm={remove}>
      {deleting && <div>{deleting.unitNo} / {deleting.tesNo}</div>}
      {deleteError && <p role="alert">{deleteError}</p>}
    </ConfirmDialog>
    <Toast message={toast} onDone={() => setToast('')} />
  </div>
}
