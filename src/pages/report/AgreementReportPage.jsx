import { useEffect, useRef, useState } from 'react'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import { Clip } from '../../components/TableCells'
import FilterPill from '../../components/FilterPill'
import RowActions from '../../components/RowActions'
import ConfirmDialog from '../../components/ConfirmDialog'
import Toast from '../../components/Toast'
import HoverTip from '../../components/HoverTip'
import DateRangePicker, { dayKey, presetRange } from '../../components/DateRangePicker'
import { ChartIcon, FileCheckIcon, TrashIcon, UserIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { agreementModule, canAccess } from '../../utils/permissions'
import { formatDate, formatHoverTime } from '../../utils/dates'
import { useTableState } from '../../hooks/useTableState'
import { agreementReportApi } from '../../api/agreementReportApi'
import '../../styles/ReportPage.css'

const SEARCH_FIELDS = ['number', 'processIdsLabel', 'customer', 'unitsLabel', 'employeeLabel', 'deletedByLabel']

// A log for the boss of the agreements submitted from processes: when, by whom,
// for which customer and machines, and the total. Laid out like Process Report.
export default function AgreementReportPage() {
  const { t, lang } = useLanguage()
  const { user } = useAuth()
  const canDelete = canAccess(user, 'agreementReport', 'manage') && canAccess(user, 'agreement', 'delete')
  const canDeleteRow = (row) => canDelete && canAccess(user, agreementModule(row.kind), 'delete')
  const [agreements, setAgreements] = useState([])
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [toast, setToast] = useState('')
  const saving = useRef(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [period, setPeriod] = useState(() => ({ ...presetRange('today'), preset: 'today' }))

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      agreementReportApi.list(controller.signal).then((rows) => { if (!controller.signal.aborted) setAgreements(rows) })
        .catch((failure) => { if (!controller.signal.aborted) setError(failure.message) })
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
      const updated = await agreementReportApi.remove(deleting.id)
      setAgreements((rows) => rows.map((row) => row.id === updated.id ? updated : row))
      setDeleting(null)
      setToast(t('agreementReport.deleted'))
    } catch { setDeleteError(t('agreementReport.deleteError')) }
    finally { saving.current = false; setBusy(false) }
  }

  const today = dayKey(new Date())
  const { from, to } = period

  const rows = agreements.map((row) => ({ ...row,
    processIdsLabel: (row.processIds || []).join(', '),
    unitsLabel: (row.units || []).join(', '),
    employeeLabel: row.createdBy?.name || '',
    deletedByLabel: row.deletedBy?.name || '',
    recordState: row.deletedAt ? 'deleted' : 'active',
    day: row.createdAt ? dayKey(new Date(row.createdAt)) : '',
  })).filter((row) => row.day >= from && row.day <= to)
  const employees = [...new Set(rows.map((row) => row.employeeLabel).filter(Boolean))].sort()
  const table = useTableState({ rows, searchFields: SEARCH_FIELDS, filterKeys: ['kind', 'employeeLabel', 'recordState'], initialSort: { key: 'createdAt', dir: -1 } })

  const locale = lang === 'zh' ? 'zh-MY' : 'en-GB'
  const dayText = formatDate
  const timeText = (value) => new Date(value).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
  const money = (value) => value.toLocaleString('en-MY', { style: 'currency', currency: 'MYR' })
  const kindText = (kind) => t(kind === 'return' ? 'agreementReport.return' : 'agreementReport.rental')

  const columns = [
    // When it was submitted: the date, and the time in a bubble on hover
    { key: 'createdAt', label: t('report.date'), sortable: true, render: (row) => row.createdAt
      ? <HoverTip tip={formatHoverTime(row.createdAt)}><time dateTime={row.createdAt} className="report-date">{dayText(row.day)}</time></HoverTip>
      : <Clip text="" /> },
    { key: 'employeeLabel', label: t('report.createdBy'), sortable: true, priority: 'p2', render: (row) => <Clip text={row.employeeLabel} /> },
    // A deleted agreement also says who deleted it and when
    { key: 'number', label: t('agreementReport.number'), sortable: true, render: (row) => <div className="report-cell">
      <Clip text={row.number} />
      {row.deletedAt && <span className="sub report-deleted-note">
        {row.deletedByLabel
          ? t('report.deletedByLine', { name: row.deletedByLabel, time: timeText(row.deletedAt) })
          : t('report.deletedLine', { time: timeText(row.deletedAt) })}
      </span>}
    </div> },
    { key: 'processIdsLabel', label: t('process.id'), sortable: true, render: (row) => <Clip text={row.processIdsLabel} tip /> },
    { key: 'kind', label: t('agreementReport.type'), sortable: true, render: (row) => <span className={`badge ${row.kind === 'return' ? 'badge--grey' : 'badge--green'}`}>{kindText(row.kind)}</span> },
    { key: 'customer', label: t('customer.col.company'), sortable: true, priority: 'p2', render: (row) => <Clip text={row.customer} tip /> },
    { key: 'unitsLabel', label: t('machine.col.unitNo'), sortable: true, priority: 'wide', render: (row) => <Clip text={row.unitsLabel} tip /> },
    { key: 'hireFrom', label: t('agreementReport.hireFrom'), sortable: true, priority: 'p3', render: (row) => <span className="report-date">{dayText(row.hireFrom) || '—'}</span> },
    { key: 'hireTo', label: t('agreementReport.hireTo'), sortable: true, priority: 'p3', render: (row) => <span className="report-date">{dayText(row.hireTo) || '—'}</span> },
    { key: 'total', label: t('agreementReport.total'), sortable: true, align: 'right', render: (row) => row.total == null ? <Clip text="" /> : <span className="report-amount">{money(row.total)}</span> },
    ...(canDelete ? [{ key: 'action', label: t('table.action'), className: 'action-col', render: (row) => row.deletedAt || !canDeleteRow(row) ? null : <RowActions label={row.number} actions={[
      { label: t('row.delete'), icon: TrashIcon, danger: true, onClick: () => { if (!saving.current) { setDeleteError(''); setDeleting(row) } } },
    ]} /> }] : []),
  ]

  const emptyTitle = from === to ? t('report.emptyDay', { date: dayText(from) }) : t('report.emptyRange')

  return <div className="report-page">
    <TableCard table={table} label={t('nav.agreementReport')} loading={loading} loadingText={t('report.loading')} loadError={error}
      onRetry={() => { setError(''); setLoading(true); setRetry((n) => n + 1) }}
      search={{ placeholder: t('agreementReport.search'), label: t('agreementReport.search') }} count={(count) => t('report.count', { count })}
      filters={<>
        <DateRangePicker value={period} max={today} onChange={(next) => { setPeriod(next); table.setPage(1) }} />
        <FilterPill icon={FileCheckIcon} label={t('agreementReport.type')} {...table.filter('kind', ['rental', 'return'], kindText)} />
        {employees.length > 0 && <FilterPill icon={UserIcon} label={t('report.createdBy')} {...table.filter('employeeLabel', employees)} />}
        <FilterPill icon={FileCheckIcon} label={t('report.recordStatus')} {...table.filter('recordState', ['active', 'deleted'], (value) => t(value === 'deleted' ? 'report.recordDeleted' : 'report.recordActive'))} />
      </>}
      empty={{ icon: ChartIcon, title: emptyTitle, text: t('agreementReport.emptyText') }} filterEmpty={{ title: t('report.empty') }}>
      <DataTable columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} rowClassName={(row) => row.deletedAt ? 'report-row--deleted' : ''} />
    </TableCard>
    <ConfirmDialog open={Boolean(deleting && canDeleteRow(deleting))} icon={TrashIcon} confirmIcon={TrashIcon} title={t('agreementReport.deleteTitle')} text={t('agreementReport.deleteText')}
      keepLabel={t('form.cancel')} confirmLabel={t(busy ? 'process.deleting' : 'row.delete')} busy={busy} onKeep={() => setDeleting(null)} onConfirm={remove}>
      {deleting && <div>{deleting.number} / {deleting.customer}</div>}
      {deleteError && <p role="alert">{deleteError}</p>}
    </ConfirmDialog>
    <Toast message={toast} onDone={() => setToast('')} />
  </div>
}
