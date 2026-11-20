import { useEffect, useState } from 'react'
import TableCard from '../components/TableCard'
import DataTable from '../components/DataTable'
import { Clip } from '../components/TableCells'
import RowActions from '../components/RowActions'
import Toast from '../components/Toast'
import { EyeIcon, PencilIcon, RefreshIcon } from '../components/icons'
import { useLanguage } from '../contexts/LanguageContext'
import { useTableState } from '../hooks/useTableState'
import { processApi } from '../api/processApi'
import ProcessFormPanel from './process/ProcessFormPanel'
import ProcessDetailsPanel from './process/ProcessDetailsPanel'

const SEARCH_FIELDS = ['id', 'machineId', 'machineLabel', 'rentalDate', 'endDate']
export default function ProcessPage() {
  const { t, lang } = useLanguage()
  const [processes, setProcesses] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [form, setForm] = useState(null)
  const [viewing, setViewing] = useState(null)
  const [toast, setToast] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    processApi.list(controller.signal).then(setProcesses).catch((failure) => { if (!controller.signal.aborted) setError(failure.message) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [retry])
  const rows = processes.map((row) => ({ ...row, machineLabel: `${row.machine.tesNo} ${row.machine.unitNo} ${row.machine.brand} ${row.machine.model}` }))
  const table = useTableState({ rows, searchFields: SEARCH_FIELDS, initialSort: { key: 'createdAt', dir: -1 } })
  const columns = [
    { key: 'machineId', label: t('process.machine'), sortable: true, render: (row) => <><Clip text={row.machineId} /><div className="sub"><Clip text={`${row.machine.tesNo} / ${row.machine.unitNo}`} /></div></> },
    { key: 'rentalDate', label: t('process.rentalDate'), sortable: true },
    { key: 'endDate', label: t('process.endDate'), sortable: true },
    { key: 'createdAt', label: t('customer.col.createdAt'), sortable: true, priority: 'p2', render: (row) => new Date(row.createdAt).toLocaleString(lang === 'zh' ? 'zh-MY' : 'en-MY') },
    { key: 'action', label: t('table.action'), className: 'action-col', render: (row) => <RowActions label={row.machine.unitNo} actions={[
      { label: t('row.view'), icon: EyeIcon, onClick: () => setViewing(row.id) },
      { label: t('row.edit'), icon: PencilIcon, onClick: () => setForm({ process: row }) },
    ]} /> },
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
    <Toast message={toast} onDone={() => setToast('')} />
  </>
}
