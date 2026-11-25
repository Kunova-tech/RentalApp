import { useState } from 'react'
import { useNavigate } from 'react-router'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import FilterPill from '../../components/FilterPill'
import { ChevronLeftIcon, FileCheckIcon, UsersIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTableState } from '../../hooks/useTableState'
import { customerApi } from '../../api/customerApi'
import { processAgreementDrafts, sameAgreementCustomer, todayProcesses } from '../../utils/processAgreements'

const SEARCH_FIELDS = ['unitNo', 'tesNo', 'customerLabel', 'rentalDate', 'endDate']
const FILTER_KEYS = ['customerId']

export default function TodayProcesses({ rows, columns, onBack, initialSelected = [], loading, loadError, onRetry }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [selected, setSelected] = useState(initialSelected)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const todaysRows = todayProcesses(rows)
  const customerLabels = new Map(todaysRows.map((row) => [row.customerId, row.customerLabel || '—']))
  const customerIds = [...customerLabels.keys()].sort((a, b) => customerLabels.get(a).localeCompare(customerLabels.get(b)))
  const table = useTableState({ rows: todaysRows, searchFields: SEARCH_FIELDS, filterKeys: FILTER_KEYS, initialSort: { key: 'createdAt', dir: -1 } })
  const customerFilter = table.filter('customerId', customerIds, (id) => customerLabels.get(id))
  const selectionTable = {
    ...table,
    search: (query) => { setError(''); table.search(query) },
    clearFilters: () => { setError(''); table.clearFilters() },
  }
  const chosen = todaysRows.filter((row) => selected.includes(row.id))
  const anchor = chosen[0] || table.list[0]
  const selectableRows = table.list.filter((row) => sameAgreementCustomer(anchor, row))
  const validSelection = chosen.every((row) => sameAgreementCustomer(chosen[0], row))
  const differentCustomer = (row) => !selected.includes(row.id) && chosen.length > 0 && !sameAgreementCustomer(chosen[0], row)
  const toggleRow = (row) => {
    if (busy || differentCustomer(row)) return
    setSelected((current) => current.includes(row.id)
      ? current.filter((id) => id !== row.id) : [...current, row.id])
  }
  const allChecked = selectableRows.length > 0 && selectableRows.every((row) => selected.includes(row.id))
  const toggleAll = () => setSelected((current) => allChecked
    ? current.filter((id) => !selectableRows.some((row) => row.id === id))
    : [...new Set([...current, ...selectableRows.map((row) => row.id)])])
  const openAgreement = async () => {
    if (busy || !chosen.length) return
    if (!validSelection) { setError(t('process.sameCustomerOnly')); return }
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
      onChange={toggleAll} disabled={busy || !selectableRows.length} />,
    render: (row) => <input type="checkbox" aria-label={t('process.selectRow', { unit: row.unitNo })}
      checked={selected.includes(row.id)} disabled={busy || differentCustomer(row)} onChange={() => toggleRow(row)} />,
  }
  return <>
    {error && <p role="alert">{error}</p>}
    <TableCard table={selectionTable} label={t('process.agreementCreation')} loading={loading} loadingText={t('process.loading')} loadError={loadError} onRetry={onRetry}
      search={{ placeholder: t('process.search'), label: t('process.search') }}
      filters={<FilterPill icon={UsersIcon} label={t('process.customer')}
        {...customerFilter} onChange={(ids) => { setError(''); customerFilter.onChange(ids) }} />}
      count={(count) => t('process.todayCount', { count, selected: chosen.length })}
      empty={{ icon: FileCheckIcon, title: t('process.todayEmpty') }} filterEmpty={{ title: t('process.todayEmpty') }}
      toolbarActions={<div className="process-toolbar-actions">
        {chosen.length > 0 && <button type="button" className="link-btn" disabled={busy}
          onClick={() => { setSelected([]); setError('') }}>{t('process.clearSelection')}</button>}
        <button type="button" className="btn" onClick={onBack} disabled={busy}>
          <ChevronLeftIcon width={18} height={18} />{t('agreement.back')}
        </button>
        <button type="button" className="btn btn--primary" disabled={!chosen.length || !validSelection || busy} onClick={openAgreement}>
          <FileCheckIcon width={18} height={18} />{t(busy ? 'process.preparingAgreement' : 'nav.agreement')}
        </button>
      </div>}>
      <DataTable columns={[selectionColumn, ...columns.filter((column) => !['action', 'returnedAt'].includes(column.key))]}
        onRowClick={toggleRow}
        rowClassName={(row) => [!busy && !differentCustomer(row) && 'process-row-selectable', selected.includes(row.id) && 'process-row-selected'].filter(Boolean).join(' ')}
        rows={table.rows} sort={table.sort} onSort={table.sortBy} />
    </TableCard>
  </>
}
