import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import { Clip } from '../../components/TableCells'
import FilterPill from '../../components/FilterPill'
import RowActions from '../../components/RowActions'
import ConfirmDialog from '../../components/ConfirmDialog'
import Toast from '../../components/Toast'
import HoverTip from '../../components/HoverTip'
import SidePanel from '../../components/SidePanel'
import { DetailRow, DetailSection } from '../../components/DetailList'
import DateRangePicker, { dayKey, presetRange } from '../../components/DateRangePicker'
import { BoxIcon, BuildingIcon, ChartIcon, EyeIcon, FileCheckIcon, TrashIcon, UserIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { agreementModule, canAccess, canDeleteAgreementReport } from '../../utils/permissions'
import { formatDate, formatHoverTime } from '../../utils/dates'
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, useTableState } from '../../hooks/useTableState'
import { agreementReportApi } from '../../api/agreementReportApi'
import '../../styles/ReportPage.css'

const SEARCH_FIELDS = ['number', 'sourceRentalNumbers', 'processIdsLabel', 'customer', 'unitsLabel', 'employeeLabel', 'deletedByLabel']
const REPORT_FILTERS = { kind: 'type', customer: 'company', units: 'machine', employeeLabel: 'createdBy', recordState: 'status' }
const SORT_FIELDS = ['number', 'kind', 'unitsLabel', 'customer', 'hireFrom', 'hireTo', 'total',
  'employeeLabel', 'createdAt', 'deletedByLabel', 'deletedAt']
const PERIOD_PRESETS = ['today', 'yesterday', 'thisWeek', 'lastWeek', 'thisMonth', 'lastMonth', 'thisYear', 'lastYear']
const validDay = (day) => /^\d{4}-\d{2}-\d{2}$/.test(day ?? '') &&
  new Date(`${day}T12:00:00Z`).toJSON()?.slice(0, 10) === day

// A log for the boss of the agreements submitted from processes: when, by whom,
// for which customer and machines, and the total. Laid out like Process Report.
export default function AgreementReportPage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const canDeleteRow = (row) => canDeleteAgreementReport(user, row.kind)
  const showActions = canAccess(user, 'agreement') || ['rental', 'return'].some((kind) => canDeleteAgreementReport(user, kind))
  const [agreements, setAgreements] = useState([])
  const viewingId = params.get('view')
  const viewing = agreements.find((row) => row.id === viewingId && canAccess(user, agreementModule(row.kind)))
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [toast, setToast] = useState('')
  const saving = useRef(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [today] = useState(() => dayKey(new Date()))
  const updateParams = (changes) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      next.delete(key)
      for (const item of Array.isArray(value) ? value : [value]) {
        if (item != null && item !== '') next.append(key, item)
      }
    }
    setParams(next, { replace: true })
  }
  const setViewingId = (id) => updateParams({ view: id })

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      agreementReportApi.list(controller.signal).then((rows) => { if (!controller.signal.aborted) setAgreements(rows) })
        .catch((failure) => { if (!controller.signal.aborted) setError(failure.message) })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [retry])

  const reload = () => {
    setError('')
    setLoading(true)
    setRetry((count) => count + 1)
  }

  const remove = async () => {
    if (!deleting || saving.current) return
    saving.current = true
    setBusy(true)
    setDeleteError('')
    try {
      const updated = await agreementReportApi.remove(deleting.id)
      setAgreements((rows) => rows.map((row) => row.id === updated.id
        ? { ...updated, sourceRentalNumbers: updated.sourceRentalNumbers?.length ? updated.sourceRentalNumbers : row.sourceRentalNumbers }
        : row))
      setDeleting(null)
      setToast(t('agreementReport.deleted'))
      reload()
    } catch (error) {
      setDeleteError(error.fields?.linkedReturnAgreement ? t('agreementReport.deleteBlockedByReturn')
        : error.fields?.machineUnavailable ? t('agreementReport.deleteBlockedByMachineStatus')
        : error.status === 409 ? error.message : t('agreementReport.deleteError'))
    }
    finally { saving.current = false; setBusy(false) }
  }

  const start = params.get('from')
  const end = params.get('to')
  const preset = params.get('period')
  const period = validDay(start) && validDay(end) && start <= end && end <= today
    ? { from: start, to: end, preset: PERIOD_PRESETS.includes(preset) ? preset : undefined }
    : { ...presetRange('today', today), preset: 'today' }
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
  const companies = [...new Set(rows.map((row) => row.customer).filter(Boolean))].sort()
  const machines = [...new Set(rows.flatMap((row) => row.units ?? []).filter(Boolean))].sort()
  const sortKey = params.get('sort')
  const page = Number(params.get('page'))
  const pageSize = Number(params.get('pageSize'))
  const table = useTableState({
    rows, searchFields: SEARCH_FIELDS,
    state: {
      query: params.get('q') ?? '',
      filters: Object.fromEntries(Object.entries(REPORT_FILTERS).map(([field, key]) => [field, params.getAll(key)])),
      sort: SORT_FIELDS.includes(sortKey) ? { key: sortKey, dir: params.get('dir') === 'desc' ? -1 : 1 } : { key: 'createdAt', dir: -1 },
      page: Number.isSafeInteger(page) && page > 0 ? page : 1,
      pageSize: PAGE_SIZES.includes(pageSize) ? pageSize : DEFAULT_PAGE_SIZE,
    },
    onStateChange: ({ query, filters, sort, page, pageSize }) => updateParams({
      ...(query !== undefined ? { q: query } : {}),
      ...(filters ? Object.fromEntries(Object.entries(REPORT_FILTERS).map(([field, key]) => [key, filters[field]])) : {}),
      ...(sort ? { sort: sort.key, dir: sort.dir === -1 ? 'desc' : 'asc' } : {}),
      ...(page !== undefined ? { page: page === 1 ? null : page } : {}),
      ...(pageSize !== undefined ? { pageSize: pageSize === DEFAULT_PAGE_SIZE ? null : pageSize } : {}),
    }),
  })

  const dayText = formatDate
  const money = (value) => value.toLocaleString('en-MY', { style: 'currency', currency: 'MYR' })
  const kindText = (kind) => t(kind === 'return' ? 'agreementReport.return' : 'agreementReport.rental')

  const columns = [
    { key: 'number', label: t('agreementReport.number'), sortable: true, render: (row) => <Clip text={row.number} /> },
    // { key: 'processIdsLabel', label: t('process.id'), sortable: true, render: (row) => <Clip text={row.processIdsLabel} tip /> },
    { key: 'kind', label: t('agreementReport.type'), sortable: true, render: (row) => <span className={`badge ${row.kind === 'return' ? 'badge--grey' : 'badge--green'}`}>{kindText(row.kind)}</span> },
    { key: 'unitsLabel', label: t('machine.col.unitNo'), sortable: true, priority: 'wide', render: (row) => <Clip text={row.unitsLabel} tip /> },
    { key: 'customer', label: t('customer.col.company'), sortable: true, priority: 'p2', render: (row) => <Clip text={row.customer} tip /> },
    { key: 'hireFrom', label: t('agreementReport.hireFrom'), sortable: true, priority: 'p3', render: (row) => <span className="report-date">{dayText(row.hireFrom) || '—'}</span> },
    { key: 'hireTo', label: t('agreementReport.hireTo'), sortable: true, priority: 'p3', render: (row) => <span className="report-date">{dayText(row.hireTo) || '—'}</span> },
    { key: 'total', label: t('agreementReport.total'), sortable: true, align: 'right', render: (row) => row.total == null ? <Clip text="" /> : <span className="report-amount">{money(row.total)}</span> },
    { key: 'employeeLabel', label: t('report.createdBy'), sortable: true, render: (row) => <Clip text={row.employeeLabel} /> },
    { key: 'createdAt', label: t('agreementReport.createdAt'), sortable: true, render: (row) => row.createdAt
      ? <HoverTip tip={formatHoverTime(row.createdAt)}><time dateTime={row.createdAt} className="report-date">{dayText(row.day)}</time></HoverTip>
      : <Clip text="" /> },
    { key: 'deletedByLabel', label: t('report.deletedBy'), sortable: true, render: (row) => <Clip text={row.deletedByLabel} tip /> },
    { key: 'deletedAt', label: t('report.deletedDate'), sortable: true, render: (row) => row.deletedAt
      ? <HoverTip tip={formatHoverTime(row.deletedAt)}><time dateTime={row.deletedAt} className="report-date">{dayText(row.deletedAt)}</time></HoverTip>
      : <Clip text="" /> },
    ...(showActions ? [{ key: 'action', label: t('table.action'), className: 'action-col', render: (row) => {
      const actions = []
      const module = agreementModule(row.kind)
      if (canAccess(user, module)) actions.push({
        label: t('row.view'), icon: EyeIcon,
        onClick: () => updateParams({ view: row.id, from, to, period: period.preset }),
      })
      if (!row.deletedAt && canDeleteRow(row)) actions.push({
        label: t('row.delete'), icon: TrashIcon, danger: true,
        disabled: row.deleteBlocked,
        disabledReason: t(row.kind === 'rental' ? 'agreementReport.deleteBlockedByReturn'
          : row.machineUnavailable ? 'agreementReport.deleteBlockedByMachineStatus' : 'agreementReport.deleteBlockedByRental'),
        onClick: () => { if (!saving.current) { setDeleteError(''); setDeleting(row) } },
      })
      return actions.length ? <RowActions label={row.number} actions={actions} /> : null
    } }] : []),
  ]

  const emptyTitle = from === to ? t('report.emptyDay', { date: dayText(from) }) : t('report.emptyRange')

  return <div className="report-page">
    <TableCard table={table} label={t('nav.agreementReport')} loading={loading} loadingText={t('report.loading')} loadError={error}
      onRetry={reload}
      search={{ placeholder: t('agreementReport.search'), label: t('agreementReport.search') }} count={(count) => t('report.count', { count })}
      filters={<>
        <DateRangePicker value={period} max={today}
          onChange={(next) => updateParams({ from: next.from, to: next.to, period: next.preset, page: null })} />
        <FilterPill icon={FileCheckIcon} label={t('agreementReport.type')} {...table.filter('kind', ['rental', 'return'], kindText)} />
        <FilterPill icon={BuildingIcon} label={t('customer.col.company')} {...table.filter('customer', companies)} />
        <FilterPill icon={BoxIcon} label={t('nav.machine')} {...table.filter('units', machines)} />
        {employees.length > 0 && <FilterPill icon={UserIcon} label={t('report.createdBy')} {...table.filter('employeeLabel', employees)} />}
        <FilterPill icon={FileCheckIcon} label={t('report.recordStatus')} {...table.filter('recordState', ['active', 'deleted'], (value) => t(value === 'deleted' ? 'report.recordDeleted' : 'report.recordActive'))} />
      </>}
      empty={{ icon: ChartIcon, title: emptyTitle, text: t('agreementReport.emptyText') }} filterEmpty={{ title: t('report.empty') }}>
      <DataTable columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} rowClassName={(row) => row.deletedAt ? 'report-row--deleted' : ''} />
    </TableCard>
    {viewing && <SidePanel open title={viewing.number} subtitle={kindText(viewing.kind)} icon={FileCheckIcon}
      onRequestClose={() => setViewingId(null)} actions={{
        onCancel: () => setViewingId(null), cancelLabel: t('form.close'),
        primary: { label: t('agreementReport.viewFull'), icon: FileCheckIcon,
          onClick: () => navigate(`/agreement?id=${encodeURIComponent(viewing.id)}${viewing.deletedAt ? '&archive=1' : ''}`, {
            state: { fromAgreementReport: true },
          }),
        },
      }}>
      <DetailSection icon={FileCheckIcon} title={t('row.view')}>
        <DetailRow label={t('agreementReport.number')} value={viewing.number} />
        {viewing.kind === 'return' && <DetailRow label={t('agreementReport.sourceRentalNumber')} value={(viewing.sourceRentalNumbers ?? []).join(', ')} />}
        <DetailRow label={t('customer.col.company')} value={viewing.customer} />
        <DetailRow label={t('machine.col.unitNo')} value={(viewing.units ?? []).join(', ')} />
        <DetailRow label={t('agreementReport.hireFrom')} value={dayText(viewing.hireFrom)} />
        <DetailRow label={t('agreementReport.hireTo')} value={dayText(viewing.hireTo)} />
        <DetailRow label={t('agreementReport.total')} value={viewing.total == null ? '' : money(viewing.total)} />
        <DetailRow label={t('report.createdBy')} value={viewing.createdBy?.name} />
        <DetailRow label={t('agreementReport.createdAt')} value={viewing.createdAt
          ? `${dayText(viewing.createdAt)} ${formatHoverTime(viewing.createdAt)}` : ''} />
        <DetailRow label={t('agreementReport.updatedBy')} value={viewing.updatedBy?.name} />
        <DetailRow label={t('agreementReport.updatedAt')} value={viewing.updatedAt
          ? `${dayText(viewing.updatedAt)} ${formatHoverTime(viewing.updatedAt)}` : ''} />
        {viewing.deletedAt && <>
          <DetailRow label={t('report.deletedBy')} value={viewing.deletedBy?.name} />
          <DetailRow label={t('report.deletedDate')} value={`${dayText(viewing.deletedAt)} ${formatHoverTime(viewing.deletedAt)}`} />
        </>}
      </DetailSection>
    </SidePanel>}
    <ConfirmDialog open={Boolean(deleting && canDeleteRow(deleting))} icon={TrashIcon} confirmIcon={TrashIcon} title={t('agreementReport.deleteTitle')}
      text={t(deleting?.kind === 'rental' ? 'agreementReport.deleteRentalText' : 'agreementReport.deleteText')}
      keepLabel={t('form.cancel')} confirmLabel={t(busy ? 'process.deleting' : 'row.delete')} busy={busy} onKeep={() => setDeleting(null)} onConfirm={remove}>
      {deleting && <div>{deleting.number} / {deleting.customer}</div>}
      {deleteError && <p role="alert">{deleteError}</p>}
    </ConfirmDialog>
    <Toast message={toast} onDone={() => setToast('')} />
  </div>
}
