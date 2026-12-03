import { useEffect, useRef, useState } from 'react'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import { Clip } from '../../components/TableCells'
import RowActions from '../../components/RowActions'
import HoverTip from '../../components/HoverTip'
import FilterPill from '../../components/FilterPill'
import ConfirmDialog from '../../components/ConfirmDialog'
import Toast from '../../components/Toast'
import DateRangePicker, { dayKey, presetRange } from '../../components/DateRangePicker'
import { formatDate, formatHoverTime } from '../../utils/dates'
import { ChartIcon, FileCheckIcon, TrashIcon, UserIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { canAccess } from '../../utils/permissions'
import { useTableState } from '../../hooks/useTableState'
import { displayNameOf } from '../../utils/customers'
import { reportApi } from '../../api/reportApi'
import '../../styles/ReportPage.css'

const SEARCH_FIELDS = ['processNumber', 'unitNo', 'tesNo', 'machineLabel', 'customerLabel', 'customerName', 'rentalDate', 'endDate', 'createdByLabel', 'deletedByLabel']

// A daily log of processes submitted in the chosen days.
export default function ReportPage() {
  const { t, lang } = useLanguage()
  const { user } = useAuth()
  const canDelete = canAccess(user, 'processReport', 'manage') && canAccess(user, 'process', 'delete')
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [toast, setToast] = useState('')
  // Which days to show: a quick choice (today, this week…) or days picked on the calendar
  const [period, setPeriod] = useState(() => ({ ...presetRange('today'), preset: 'today' }))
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
  const { from, to } = period

  const rows = reports.map((row) => ({ ...row, unitNo: row.machine?.unitNo ?? '', tesNo: row.machine?.tesNo ?? '',
    machineLabel: [row.machine?.brand, row.machine?.model].filter(Boolean).join(' '),
    customerLabel: row.customer ? displayNameOf(row.customer) : '', customerName: row.customer?.name ?? '',
    recordState: row.deletedAt ? 'deleted' : 'active',
    createdByLabel: row.createdBy?.name || '',
    deletedByLabel: row.deletedBy?.name || '',
    day: row.createdAt ? dayKey(new Date(row.createdAt)) : '',
  })).filter((row) => row.day >= from && row.day <= to)
  const creators = [...new Set(rows.map((row) => row.createdByLabel).filter(Boolean))].sort()
  const table = useTableState({ rows, searchFields: SEARCH_FIELDS, filterKeys: ['createdByLabel', 'recordState'], initialSort: { key: 'createdAt', dir: 1 } })

  const locale = lang === 'zh' ? 'zh-MY' : 'en-GB'
  const dayText = formatDate
  const timeText = (value) => new Date(value).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
  const money = (value) => value.toLocaleString('en-MY', { style: 'currency', currency: 'MYR' })

  const columns = [
    { key: 'processNumber', label: t('process.id'), sortable: true, render: (row) => <Clip text={row.processNumber} /> },
    // When it was submitted: the date, and the time in a bubble on hover (like the other lists)
    { key: 'createdAt', label: t('report.date'), sortable: true, render: (row) => row.createdAt
      ? <HoverTip tip={formatHoverTime(row.createdAt)}><time dateTime={row.createdAt} className="report-date">{dayText(row.day)}</time></HoverTip>
      : <Clip text="" /> },
    { key: 'createdByLabel', label: t('report.createdBy'), sortable: true, render: (row) => <Clip text={row.createdByLabel} /> },
    // Only the Unit No; a deleted record also says who deleted it and when
    { key: 'unitNo', label: t('machine.col.unitNo'), sortable: true, render: (row) => <div className="report-cell">
      <Clip text={row.unitNo} />
      {row.deletedAt && <span className="sub report-deleted-note">
        {row.deletedByLabel
          ? t('report.deletedByLine', { name: row.deletedByLabel, time: timeText(row.deletedAt) })
          : t('report.deletedLine', { time: timeText(row.deletedAt) })}
      </span>}
    </div> },
    { key: 'customerLabel', label: t('customer.col.company'), sortable: true, priority: 'p2', render: (row) => <Clip text={row.customerLabel} /> },
    { key: 'rentalDate', label: t('report.rentFrom'), sortable: true, priority: 'p3', render: (row) => <span className="report-date">{dayText(row.rentalDate) || '—'}</span> },
    // A dash when no return date was set
    { key: 'endDate', label: t('report.returnDate'), sortable: true, priority: 'p3', render: (row) => <span className="report-date">{dayText(row.endDate) || '—'}</span> },
    { key: 'price', label: t('report.rentalAmount'), sortable: true, align: 'right', render: (row) => row.price == null ? <Clip text="" /> : <span className="report-amount">{money(row.price)}</span> },
    ...(canDelete ? [{ key: 'action', label: t('table.action'), className: 'action-col', render: (row) => row.deletedAt ? null : <RowActions label={row.unitNo} actions={[
      { label: t('row.delete'), icon: TrashIcon, danger: true, onClick: () => { if (!saving.current) { setDeleteError(''); setDeleting(row) } } },
    ]} /> }] : []),
  ]

  const emptyTitle = from === to ? t('report.emptyDay', { date: dayText(from) }) : t('report.emptyRange')

  return <div className="report-page">
    <TableCard table={table} label={t('nav.processReport')} loading={loading} loadingText={t('report.loading')} loadError={error}
      onRetry={() => { setError(''); setLoading(true); setRetry((n) => n + 1) }}
      search={{ placeholder: t('report.search'), label: t('report.search') }} count={(count) => t('report.count', { count })}
      filters={<>
        <DateRangePicker value={period} max={today} onChange={(next) => { setPeriod(next); table.setPage(1) }} />
        {creators.length > 0 && <FilterPill icon={UserIcon} label={t('report.createdBy')} {...table.filter('createdByLabel', creators)} />}
        <FilterPill icon={FileCheckIcon} label={t('report.recordStatus')} {...table.filter('recordState', ['active', 'deleted'], (value) => t(value === 'deleted' ? 'report.recordDeleted' : 'report.recordActive'))} />
      </>}
      empty={{ icon: ChartIcon, title: emptyTitle, text: t('report.emptyDayText') }} filterEmpty={{ title: t('report.empty') }}>
      <DataTable columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} rowClassName={(row) => row.deletedAt ? 'report-row--deleted' : ''} />
    </TableCard>
    <ConfirmDialog open={canDelete && Boolean(deleting)} icon={TrashIcon} confirmIcon={TrashIcon} title={t('report.deleteTitle')} text={t('report.deleteText')}
      keepLabel={t('form.cancel')} confirmLabel={t(busy ? 'process.deleting' : 'row.delete')} busy={busy} onKeep={() => setDeleting(null)} onConfirm={remove}>
      {deleting && <div>{deleting.unitNo} / {deleting.tesNo}</div>}
      {deleteError && <p role="alert">{deleteError}</p>}
    </ConfirmDialog>
    <Toast message={toast} onDone={() => setToast('')} />
  </div>
}
