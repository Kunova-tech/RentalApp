import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { agreementApi } from '../../api/agreementApi'
import ConfirmDialog from '../../components/ConfirmDialog'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import DateRangePicker, { presetRange } from '../../components/DateRangePicker'
import FilterPill from '../../components/FilterPill'
import { Clip } from '../../components/TableCells'
import HoverTip from '../../components/HoverTip'
import RowActions from '../../components/RowActions'
import Toast from '../../components/Toast'
import StatusToggle from '../../components/StatusToggle'
import { BoxIcon, BuildingIcon, CheckIcon, EyeIcon, PencilIcon, RefreshIcon, TrashIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { canAccess } from '../../utils/permissions'
import { useTableState } from '../../hooks/useTableState'
import { processApi } from '../../api/processApi'
import ProcessFormPanel from './ProcessFormPanel'
import ProcessDetailsPanel from './ProcessDetailsPanel'
import ProcessPriceSummary from './ProcessPriceSummary'
import { displayNameOf } from '../../utils/customers'
import TodayProcesses from './TodayProcesses'
import { formatDate, formatDateTime } from '../../utils/dates'
import { malaysiaDate } from '../../utils/processAgreements'

const SEARCH_FIELDS = ['processNumber', 'unitNo', 'tesNo', 'machineLabel', 'customerLabel', 'rentalDate', 'endDate']
const FILTER_KEYS = ['machineId', 'customerId']
const allDates = () => ({ ...presetRange('all', malaysiaDate()), preset: 'all' })

export default function ProcessPage() {
  const { state } = useLocation()
  const { t, lang } = useLanguage()
  const { user } = useAuth()
  const canChangeProcess = canAccess(user, 'process', 'edit')
  const canDeleteProcess = canAccess(user, 'process', 'delete')
  const canLoadProcessOptions = canAccess(user, 'company') && canAccess(user, 'machine')
  const canEditProcess = canChangeProcess && canLoadProcessOptions
  const canAddProcess = canAccess(user, 'process', 'create') && canLoadProcessOptions
  const canCreateRental = canAccess(user, 'rentalAgreement', 'create')
  const canCreateReturn = canAccess(user, 'returnAgreement', 'create') && canAccess(user, 'rentalAgreement')
  const [processes, setProcesses] = useState([])
  const [period, setPeriod] = useState(allDates)
  const [agreementLinks, setAgreementLinks] = useState([])
  const [agreementLinksError, setAgreementLinksError] = useState(false)
  const [agreementMode, setAgreementMode] = useState(state?.agreementMode || (state?.showToday ? 'rental' : ''))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [form, setForm] = useState(null)
  const [viewing, setViewing] = useState(state?.viewingProcessId ?? null)
  const [toast, setToast] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [deletingBusy, setDeletingBusy] = useState(false)
  const [statusBusyId, setStatusBusyId] = useState('')
  const [returning, setReturning] = useState(null)
  const [returnBusy, setReturnBusy] = useState(false)
  const [returnError, setReturnError] = useState('')
  const mutation = useRef(false)
  const confirmReturn = async () => {
    if (!returning || mutation.current) return
    mutation.current = true
    setReturnBusy(true)
    setReturnError('')
    try {
      const updated = await processApi.confirmReturn(returning.id)
      setProcesses((list) => list.map((item) => item.id === updated.id ? updated : item))
      setReturning(null)
      setToast(t('process.returnSaved'))
    } catch {
      setReturnError(t('process.error.return'))
    } finally {
      mutation.current = false
      setReturnBusy(false)
    }
  }
  const changeStatus = async (row, status) => {
    if (mutation.current) return
    mutation.current = true
    setStatusBusyId(row.id)
    try {
      const updated = await processApi.status(row.id, status)
      setProcesses((list) => list.map((item) => item.id === row.id ? updated : item))
      if (status === 'disable') {
        if (viewing === row.id) setViewing(null)
        if (form?.process?.id === row.id) setForm(null)
      }
      setToast(t('status.saved'))
    } catch {
      setToast(t('status.error'))
    } finally {
      mutation.current = false
      setStatusBusyId('')
    }
  }
  const deleteProcess = async () => {
    if (!deleting || mutation.current) return
    mutation.current = true
    setDeletingBusy(true)
    try {
      await processApi.remove(deleting.id)
      setProcesses((list) => list.filter((row) => row.id !== deleting.id))
      if (viewing === deleting.id) setViewing(null)
      if (form?.process?.id === deleting.id) setForm(null)
      setDeleting(null)
      setToast(t('process.deleted'))
    } catch {
      setToast(t('process.error.delete'))
    } finally {
      mutation.current = false
      setDeletingBusy(false)
    }
  }
  useEffect(() => {
    const controller = new AbortController()
    // StrictMode cleans up its initial development effect before this request starts.
    const timer = setTimeout(() => {
      setAgreementLinksError(false)
      Promise.all([processApi.list(controller.signal), agreementApi.processLinks(controller.signal)])
        .then(([rows, links]) => {
          if (!controller.signal.aborted) { setProcesses(rows); setAgreementLinks(links) }
        })
        .catch((failure) => { if (!controller.signal.aborted) setError(failure.message) })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [retry])
  const rows = processes.map((row) => ({ ...row, customerLabel: row.customer ? displayNameOf(row.customer) : '', unitNo: row.machine.unitNo, tesNo: row.machine.tesNo, machineLabel: `${row.machine.tesNo} ${row.machine.unitNo} ${row.machine.brand} ${row.machine.model}` }))
  const dateFiltered = period.preset !== 'all'
  const filteredRows = dateFiltered ? rows.filter((row) => {
    const day = malaysiaDate(row.createdAt)
    return day && day >= period.from && day <= period.to
  }) : rows
  const table = useTableState({ rows: filteredRows, searchFields: SEARCH_FIELDS, filterKeys: FILTER_KEYS, initialSort: { key: 'createdAt', dir: -1 } })
  const machineLabels = new Map(rows.map((row) => [row.machineId, [row.unitNo, row.tesNo].filter(Boolean).join(' / ')]))
  const companyLabels = new Map(rows.map((row) => [row.customerId, row.customerLabel || '-']))
  const machineIds = [...machineLabels.keys()].sort((a, b) => machineLabels.get(a).localeCompare(machineLabels.get(b), lang, { numeric: true }))
  const companyIds = [...companyLabels.keys()].sort((a, b) => companyLabels.get(a).localeCompare(companyLabels.get(b), lang))
  const clearFilters = () => {
    table.clearFilters()
    setPeriod(allDates())
  }
  const processTable = { ...table, total: rows.length, filtering: table.filtering || dateFiltered, clearFilters }
  const columns = [
    { key: 'processNumber', label: t('process.id'), sortable: true, render: (row) => <Clip text={row.processNumber} /> },
    { key: 'unitNo', label: t('process.machineUnitNo'), sortable: true, render: (row) => <Clip text={row.unitNo} /> },
    { key: 'tesNo', label: t('process.machineTesNo'), sortable: true, render: (row) => <Clip text={row.tesNo} /> },
    { key: 'customerLabel', label: t('process.customer'), sortable: true, render: (row) => <Clip text={row.customerLabel} /> },
    // ...(import.meta.env.DEV ? [{ key: 'agreements', label: 'Agreement (Developer)', render: (row) => {
    //   if (agreementLinksError) return <span title={t('agreement.loadError')}>!</span>
    //   const linked = agreementLinks.filter((agreement) => agreement.processId === row.id)
    //     .sort((a, b) => Number(a.kind === 'return') - Number(b.kind === 'return'))
    //   return linked.length ? <div style={{ display: 'flex', flexWrap: 'wrap' }}>
    //     {linked.map((agreement, index) => <span key={agreement.id} style={{ display: 'inline-flex' }}>
    //       {index > 0 && <span>/</span>}
    //       <Link to={`/agreement?id=${agreement.id}`} state={{ fromProcessId: row.id }}
    //       title={`${t(`agreement.tab.${agreement.kind}`)} · ${agreement.id}`} onClick={(event) => event.stopPropagation()}>{agreement.number}</Link>
    //     </span>)}
    //   </div> : <Clip text="" />
    // } }] : []),
    { key: 'price', label: t('process.price'), sortable: true, render: (row) => row.price == null ? <Clip text="" /> : row.price.toLocaleString('en-MY', { style: 'currency', currency: 'MYR' }) },
    { key: 'rentalDate', label: t('process.rentalDate'), sortable: true, render: (row) => <time dateTime={row.rentalDate}>{formatDate(row.rentalDate)}</time> },
    { key: 'endDate', label: t('process.endDate'), sortable: true, render: (row) => row.endDate ? <time dateTime={row.endDate}>{formatDate(row.endDate)}</time> : <Clip text="" /> },
    { key: 'createdAt', label: t('customer.col.createdAt'), sortable: true, priority: 'p2', render: (row) => {
      const date = new Date(row.createdAt)
      if (!row.createdAt || Number.isNaN(date.getTime())) return <Clip text="" />
      const locale = lang === 'zh' ? 'zh-MY' : 'en-MY'
      return <HoverTip tip={date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}><time dateTime={row.createdAt}>{formatDate(date)}</time></HoverTip>
    } },
    { key: 'returnedAt', label: t('process.returnStatus'), sortable: true, render: (row) => row.returnedAt
      ? <span className="badge badge--dot badge--green" title={formatDateTime(row.returnedAt, lang === 'zh' ? 'zh-MY' : 'en-MY')}>{t('process.returned')}</span>
      : <span className="badge badge--dot badge--grey">{t('process.notReturned')}</span> },
    // { key: 'status', label: t('status.label'), sortable: true, render: (row) => <StatusToggle value={row.status} label={row.machine.unitNo}
    //   disabled={Boolean(statusBusyId) || deletingBusy || returnBusy} onChange={(status) => changeStatus(row, status)} /> },
    { key: 'action', label: t('table.action'), className: 'action-col', render: (row) => {
      const disabled = row.status === 'disable'
      let returnReason = ''
      if (!row.returnedAt) {
        if (disabled) returnReason = t('process.returnRequiresEnabled')
        else if (row.rentalDate > malaysiaDate()) {
          returnReason = t('process.returnStartsOn', { date: formatDate(row.rentalDate) })
        } else if (!agreementLinks.some((link) => link.processId === row.id && link.kind === 'rental')) {
          returnReason = t('process.returnRequiresRental')
        }
      }
      return <RowActions label={row.machine.unitNo} actions={[
        ...(canChangeProcess && !row.returnedAt ? [{
          label: t('process.confirmReturn'), icon: CheckIcon, disabled: Boolean(returnReason), disabledReason: returnReason,
          onClick: () => {
            if (mutation.current) return
            setReturnError('')
            setReturning(row)
          },
        }] : []),
        ...(disabled && canDeleteProcess ? [
          { label: t('row.delete'), icon: TrashIcon, danger: true, onClick: () => setDeleting(row) },
        ] : [
          { label: t('row.view'), icon: EyeIcon, onClick: () => setViewing(row.id) },
          ...(!disabled && canEditProcess ? [{ label: t('row.edit'), icon: PencilIcon, onClick: () => setForm({ process: row }) }] : []),
        ]),
      ]} />
    } },
  ]
  if ((agreementMode === 'rental' && canCreateRental) || (agreementMode === 'return' && canCreateReturn)) return <TodayProcesses key={agreementMode} kind={agreementMode} rows={rows} agreementLinks={agreementLinks} columns={columns} initialSelected={state?.selectedProcessIds}
    loading={loading} loadError={error} onRetry={() => { setError(''); setLoading(true); setRetry((n) => n + 1) }}
    onBack={() => setAgreementMode('')} />
  return <>
    <TableCard table={processTable} label={t('nav.process')} loading={loading} loadingText={t('process.loading')} loadError={error} onRetry={() => { setError(''); setLoading(true); setRetry((n) => n + 1) }}
      search={{ placeholder: t('process.search'), label: t('process.search') }} count={(count) => t('process.count', { count })} addLabel={canAddProcess ? t('process.add') : undefined} onAdd={() => setForm({})}
      filters={<>
        <FilterPill icon={BoxIcon} label={t('nav.machine')} {...table.filter('machineId', machineIds, (id) => machineLabels.get(id))} />
        <FilterPill icon={BuildingIcon} label={t('process.customer')} {...table.filter('customerId', companyIds, (id) => companyLabels.get(id))} />
        <DateRangePicker value={period} max={malaysiaDate()} allowAll onChange={(next) => {
          setPeriod(next)
          table.setPage(1)
        }} />
      </>}
      footerSummary={<ProcessPriceSummary
        rows={table.list}
        period={period}
        query={table.query}
        machines={table.filters.machineId.map((id) => machineLabels.get(id) ?? id)}
        companies={table.filters.customerId.map((id) => companyLabels.get(id) ?? (id || '-'))}
      />}
      toolbarActions={(canCreateRental || canCreateReturn) && <>
        {canCreateRental && <button type="button" className="btn" onClick={() => setAgreementMode('rental')} disabled={loading || Boolean(error)}>{t('process.agreementCreation')}</button>}
        {canCreateReturn && <button type="button" className="btn" onClick={() => setAgreementMode('return')} disabled={loading || Boolean(error)}>{t('process.returnAgreementCreation')}</button>}
      </>}
      empty={{ icon: RefreshIcon, title: t('process.empty'), text: t('process.emptyText') }} filterEmpty={{ title: t('process.empty') }}>
      <DataTable columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} />
    </TableCard>
    {form && (form.process ? canEditProcess : canAddProcess) && <ProcessFormPanel key={form.process?.id || 'new'} process={form.process} onClose={() => setForm(null)} onSaved={(row) => {
      setProcesses((list) => form.process ? list.map((item) => item.id === row.id ? row : item) : [row, ...list])
      setForm(null)
      clearFilters()
      setToast(t('process.saved'))
    }} />}
    {viewing && <ProcessDetailsPanel key={viewing} id={viewing} onClose={() => setViewing(null)} onEdit={canEditProcess ? (row) => { setViewing(null); setForm({ process: row }) } : undefined} />}
    <ConfirmDialog open={canDeleteProcess && Boolean(deleting)} icon={TrashIcon} confirmIcon={TrashIcon}
      title={t('process.deleteTitle')} text={t('process.deleteText')}
      keepLabel={t('form.cancel')} confirmLabel={deletingBusy ? t('process.deleting') : t('row.delete')}
      busy={deletingBusy} onKeep={() => setDeleting(null)} onConfirm={deleteProcess}>
      {deleting && <><div>{deleting.machine.unitNo} · {deleting.machine.tesNo}</div><div className="sub">{deleting.rentalDate} – {deleting.endDate}</div></>}
    </ConfirmDialog>
    <ConfirmDialog open={canChangeProcess && Boolean(returning)} title={t('process.confirmReturn')} text={t('process.returnText')}
      keepLabel={t('form.cancel')} confirmLabel={t(returnBusy ? 'process.returning' : 'process.confirmReturn')}
      busy={returnBusy} onKeep={() => setReturning(null)} onConfirm={confirmReturn}>
      {returning && <div>{returning.machine.unitNo} / {returning.machine.tesNo}</div>}
      {returnError && <p role="alert">{returnError}</p>}
    </ConfirmDialog>
    <Toast message={toast} onDone={() => setToast('')} />
  </>
}
