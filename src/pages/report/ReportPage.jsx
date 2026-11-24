import { useEffect, useRef, useState } from 'react'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import { Clip } from '../../components/TableCells'
import RowActions from '../../components/RowActions'
import FilterPill from '../../components/FilterPill'
import ConfirmDialog from '../../components/ConfirmDialog'
import Toast from '../../components/Toast'
import HoverTip from '../../components/HoverTip'
import { ArrowRightIcon, ChartIcon, FileCheckIcon, TrashIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTableState } from '../../hooks/useTableState'
import { displayNameOf } from '../../utils/customers'
import { reportApi } from '../../api/reportApi'
import '../../styles/ReportPage.css'

const SEARCH_FIELDS = ['unitNo', 'tesNo', 'machineLabel', 'customerLabel', 'customerName', 'rentalDate', 'endDate', 'deletedByLabel']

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
  const rows = reports.map((row) => ({ ...row, unitNo: row.machine?.unitNo ?? '', tesNo: row.machine?.tesNo ?? '',
    machineLabel: [row.machine?.brand, row.machine?.model].filter(Boolean).join(' '),
    customerLabel: row.customer ? displayNameOf(row.customer) : '', customerName: row.customer?.name ?? '',
    recordState: row.deletedAt ? 'deleted' : 'active',
    deletedByLabel: row.deletedBy?.name || '',
  }))
  const table = useTableState({ rows, searchFields: SEARCH_FIELDS, filterKeys: ['recordState'], initialSort: { key: 'createdAt', dir: -1 } })
  const dateTime = (value) => value ? new Date(value).toLocaleString(lang === 'zh' ? 'zh-MY' : 'en-MY') : ''
  const locale = lang === 'zh' ? 'zh-MY' : 'en-GB'
  const dateLabel = (value) => value || t('report.openEnded')
  const money = (value) => value.toLocaleString('en-MY', { style: 'currency', currency: 'MYR' })
  const columns = [
    { key: 'createdAt', label: t('report.recordedOn'), sortable: true, render: (row) => row.createdAt
      ? <HoverTip tip={new Date(row.createdAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}><time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })}</time></HoverTip>
      : <Clip text="" /> },
    { key: 'unitNo', label: t('report.machine'), sortable: true, render: (row) => <div className="report-cell">
      <Clip text={row.unitNo} />
      <span className="sub"><Clip text={[row.tesNo, row.machineLabel].filter(Boolean).join(' · ')} /></span>
    </div> },
    { key: 'customerLabel', label: t('process.customer'), sortable: true, render: (row) => <Clip text={row.customerLabel} /> },
    { key: 'rentalDate', label: t('report.rentalPeriod'), sortable: true, render: (row) => <div className="report-cell">
      <span className="report-period"><span title={row.rentalTime || undefined}>{dateLabel(row.rentalDate)}</span><ArrowRightIcon width={14} height={14} /><span title={row.returnTime || undefined}>{dateLabel(row.endDate)}</span></span>
      {/* <span className="sub">{t('report.originalBooking')}</span> */}
    </div> },
    { key: 'price', label: t('report.rentalAmount'), sortable: true, align: 'right', render: (row) => row.price == null ? <Clip text="" /> : <span className="report-amount">{money(row.price)}</span> },
    { key: 'recordState', label: t('report.recordStatus'), sortable: true, render: (row) => <span className={`badge badge--dot ${row.deletedAt ? 'badge--grey report-state--deleted' : 'badge--green'}`} title={row.deletedAt ? dateTime(row.deletedAt) : undefined}>
      {t(row.deletedAt ? 'report.recordDeleted' : 'report.recordActive')}
    </span> },
    { key: 'deletedByLabel', label: t('report.deletedBy'), sortable: true, render: (row) => row.deletedByLabel
      ? <span className="report-deleted-by" title={row.deletedBy?.name || row.deletedByLabel}>{row.deletedByLabel}</span> : <Clip text="" /> },
    { key: 'action', label: t('table.action'), className: 'action-col', render: (row) => row.deletedAt ? null : <RowActions label={row.unitNo} actions={[
      { label: t('row.delete'), icon: TrashIcon, danger: true, onClick: () => { if (!saving.current) { setDeleteError(''); setDeleting(row) } } },
    ]} /> },
  ]
  return <div className="report-page">
    <TableCard table={table} label={t('nav.report')} loading={loading} loadingText={t('report.loading')} loadError={error}
      onRetry={() => { setError(''); setLoading(true); setRetry((n) => n + 1) }}
      search={{ placeholder: t('report.search'), label: t('report.search') }} count={(count) => t('report.count', { count })}
      filters={<FilterPill icon={FileCheckIcon} label={t('report.recordStatus')} {...table.filter('recordState', ['active', 'deleted'], (value) => t(value === 'deleted' ? 'report.recordDeleted' : 'report.recordActive'))} />}
      empty={{ icon: ChartIcon, title: t('report.empty'), text: t('report.emptyText') }} filterEmpty={{ title: t('report.empty') }}>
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
