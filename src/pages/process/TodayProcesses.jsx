import { useState } from 'react'
import { useNavigate } from 'react-router'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import { ChevronLeftIcon, FileCheckIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTableState } from '../../hooks/useTableState'
import { customerApi } from '../../api/customerApi'
import { processAgreementDrafts, todayProcesses } from '../../utils/processAgreements'

const SEARCH_FIELDS = ['unitNo', 'tesNo', 'customerLabel', 'rentalDate', 'endDate']

export default function TodayProcesses({ rows, columns, onBack, initialSelected = [], loading, loadError, onRetry }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [selected, setSelected] = useState(initialSelected)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const todaysRows = todayProcesses(rows)
  const table = useTableState({ rows: todaysRows, searchFields: SEARCH_FIELDS, initialSort: { key: 'createdAt', dir: -1 } })
  const chosen = todaysRows.filter((row) => selected.includes(row.id))
  const allChecked = table.list.length > 0 && table.list.every((row) => selected.includes(row.id))
  const toggleAll = () => setSelected((current) => allChecked
    ? current.filter((id) => !table.list.some((row) => row.id === id))
    : [...new Set([...current, ...table.list.map((row) => row.id)])])
  const openAgreement = async () => {
    if (busy || !chosen.length) return
    setBusy(true)
    setError('')
    try {
      const customers = chosen.some((row) => row.customerId) ? await customerApi.list() : []
      navigate('/agreement', { state: { processAgreementDrafts: processAgreementDrafts(chosen, customers) } })
    } catch {
      setError(t('process.agreementError'))
    } finally { setBusy(false) }
  }
  const selectionColumn = {
    key: 'selection', className: 'process-selection',
    label: <input type="checkbox" aria-label={t('process.selectAll')} checked={allChecked}
      ref={(node) => { if (node) node.indeterminate = !allChecked && table.list.some((row) => selected.includes(row.id)) }}
      onChange={toggleAll} disabled={busy || !table.list.length} />,
    render: (row) => <input type="checkbox" aria-label={t('process.selectRow', { unit: row.unitNo })}
      checked={selected.includes(row.id)} disabled={busy} onChange={() => setSelected((current) => current.includes(row.id)
        ? current.filter((id) => id !== row.id) : [...current, row.id])} />,
  }
  return <>
    {error && <p role="alert">{error}</p>}
    <TableCard table={table} label={t('process.today')} loading={loading} loadingText={t('process.loading')} loadError={loadError} onRetry={onRetry}
      search={{ placeholder: t('process.search'), label: t('process.search') }}
      count={(count) => t('process.todayCount', { count, selected: chosen.length })}
      empty={{ icon: FileCheckIcon, title: t('process.todayEmpty') }} filterEmpty={{ title: t('process.todayEmpty') }}
      toolbarActions={<div className="process-toolbar-actions">
        <button type="button" className="btn" onClick={onBack} disabled={busy}>
          <ChevronLeftIcon width={18} height={18} />{t('agreement.back')}
        </button>
        <button type="button" className="btn btn--primary" disabled={!chosen.length || busy} onClick={openAgreement}>
          <FileCheckIcon width={18} height={18} />{t(busy ? 'process.preparingAgreement' : 'nav.agreement')}
        </button>
      </div>}>
      <DataTable columns={[selectionColumn, ...columns.filter((column) => column.key !== 'action')]}
        rows={table.rows} sort={table.sort} onSort={table.sortBy} />
    </TableCard>
  </>
}
