import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../components/ConfirmDialog'
import TableCard from '../components/TableCard'
import DataTable from '../components/DataTable'
import { Clip } from '../components/TableCells'
import HoverTip from '../components/HoverTip'
import RowActions from '../components/RowActions'
import Toast from '../components/Toast'
import StatusToggle from '../components/StatusToggle'
import { EyeIcon, PencilIcon, RefreshIcon, TrashIcon } from '../components/icons'
import { useLanguage } from '../contexts/LanguageContext'
import { useTableState } from '../hooks/useTableState'
import { processApi } from '../api/processApi'
import ProcessFormPanel from './process/ProcessFormPanel'
import ProcessDetailsPanel from './process/ProcessDetailsPanel'
import { displayNameOf } from '../utils/customers'

const SEARCH_FIELDS = ['id', 'unitNo', 'tesNo', 'machineLabel', 'customerLabel', 'rentalDate', 'endDate']
export default function ProcessPage() {
  const { t, lang } = useLanguage()
  const [processes, setProcesses] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [form, setForm] = useState(null)
  const [viewing, setViewing] = useState(null)
  const [toast, setToast] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [deletingBusy, setDeletingBusy] = useState(false)
  const [statusBusyId, setStatusBusyId] = useState('')
  const mutation = useRef(false)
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
    processApi.list(controller.signal).then(setProcesses).catch((failure) => { if (!controller.signal.aborted) setError(failure.message) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [retry])
  const rows = processes.map((row) => ({ ...row, customerLabel: row.customer ? displayNameOf(row.customer) : '', unitNo: row.machine.unitNo, tesNo: row.machine.tesNo, machineLabel: `${row.machine.tesNo} ${row.machine.unitNo} ${row.machine.brand} ${row.machine.model}` }))
  const table = useTableState({ rows, searchFields: SEARCH_FIELDS, initialSort: { key: 'createdAt', dir: -1 } })
  const columns = [
    { key: 'unitNo', label: t('process.machineUnitNo'), sortable: true, render: (row) => <Clip text={row.unitNo} /> },
    { key: 'tesNo', label: t('process.machineTesNo'), sortable: true, render: (row) => <Clip text={row.tesNo} /> },
    { key: 'customerLabel', label: t('process.customer'), sortable: true, render: (row) => <Clip text={row.customerLabel} /> },
    { key: 'price', label: t('process.price'), sortable: true, render: (row) => row.price == null ? <Clip text="" /> : row.price.toLocaleString('en-MY', { style: 'currency', currency: 'MYR' }) },
    { key: 'rentalDate', label: t('process.rentalDate'), sortable: true, render: (row) => <HoverTip tip={`${t('process.rentalTime')}: ${row.rentalTime || '—'}`}><time dateTime={`${row.rentalDate}${row.rentalTime ? `T${row.rentalTime}` : ''}`}>{row.rentalDate}</time></HoverTip> },
    { key: 'endDate', label: t('process.endDate'), sortable: true, render: (row) => <HoverTip tip={`${t('process.returnTime')}: ${row.returnTime || '—'}`}><time dateTime={`${row.endDate}${row.returnTime ? `T${row.returnTime}` : ''}`}>{row.endDate}</time></HoverTip> },
    { key: 'createdAt', label: t('customer.col.createdAt'), sortable: true, priority: 'p2', render: (row) => {
      const date = new Date(row.createdAt)
      if (!row.createdAt || Number.isNaN(date.getTime())) return <Clip text="" />
      const locale = lang === 'zh' ? 'zh-MY' : 'en-MY'
      return <HoverTip tip={date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}><time dateTime={row.createdAt}>{date.toLocaleDateString(locale)}</time></HoverTip>
    } },
    { key: 'status', label: t('status.label'), sortable: true, render: (row) => <StatusToggle value={row.status} label={row.machine.unitNo}
      disabled={Boolean(statusBusyId) || deletingBusy} onChange={(status) => changeStatus(row, status)} /> },
    { key: 'action', label: t('table.action'), className: 'action-col', render: (row) => <RowActions label={row.machine.unitNo} actions={[
      { label: t('row.view'), icon: EyeIcon, onClick: () => setViewing(row.id) },
      { label: t('row.edit'), icon: PencilIcon, onClick: () => setForm({ process: row }) },
      { label: t('row.delete'), icon: TrashIcon, danger: true, onClick: () => setDeleting(row) },
    ].filter((action) => row.status === 'disable' ? action.danger : !action.danger)} /> },
  ]
  return <>
    <TableCard table={table} label={t('nav.process')} loading={loading} loadingText={t('process.loading')} loadError={error} onRetry={() => { setError(''); setLoading(true); setRetry((n) => n + 1) }}
      search={{ placeholder: t('process.search'), label: t('process.search') }} count={(count) => t('process.count', { count })} addLabel={t('process.add')} onAdd={() => setForm({})}
      empty={{ icon: RefreshIcon, title: t('process.empty'), text: t('process.emptyText') }} filterEmpty={{ title: t('process.empty') }}>
      <DataTable columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} />
    </TableCard>
    {form && <ProcessFormPanel key={form.process?.id || 'new'} process={form.process} onClose={() => setForm(null)} onSaved={(row) => {
      setProcesses((list) => form.process ? list.map((item) => item.id === row.id ? row : item) : [row, ...list])
      setForm(null)
      table.clearFilters()
      setToast(t('process.saved'))
    }} />}
    {viewing && <ProcessDetailsPanel key={viewing} id={viewing} onClose={() => setViewing(null)} onEdit={(row) => { setViewing(null); setForm({ process: row }) }} />}
    <ConfirmDialog open={Boolean(deleting)} icon={TrashIcon} confirmIcon={TrashIcon}
      title={t('process.deleteTitle')} text={t('process.deleteText')}
      keepLabel={t('form.cancel')} confirmLabel={deletingBusy ? t('process.deleting') : t('row.delete')}
      busy={deletingBusy} onKeep={() => setDeleting(null)} onConfirm={deleteProcess}>
      {deleting && <><div>{deleting.machine.unitNo} · {deleting.machine.tesNo}</div><div className="sub">{deleting.rentalDate} – {deleting.endDate}</div></>}
    </ConfirmDialog>
    <Toast message={toast} onDone={() => setToast('')} />
  </>
}
