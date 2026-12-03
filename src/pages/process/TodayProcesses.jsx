import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import TableCard from '../../components/TableCard'
import DataTable from '../../components/DataTable'
import FilterPill from '../../components/FilterPill'
import DateRangePicker, { presetRange } from '../../components/DateRangePicker'
import { ChevronLeftIcon, FileCheckIcon, UsersIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTableState } from '../../hooks/useTableState'
import { customerApi } from '../../api/customerApi'
import { agreementApi } from '../../api/agreementApi'
import { agreedProcesses, malaysiaDate, processAgreementDrafts, returnAgreementDrafts, sameAgreementCustomer, unassignedProcesses } from '../../utils/processAgreements'
import ProcessPriceSummary from './ProcessPriceSummary'

const SEARCH_FIELDS = ['processNumber', 'unitNo', 'tesNo', 'customerLabel', 'rentalDate', 'endDate']
const FILTER_KEYS = ['customerId']

export default function TodayProcesses({ kind = 'rental', rows, agreementLinks, columns, onBack, initialSelected = [], loading, loadError, onRetry }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [selected, setSelected] = useState(initialSelected)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [period, setPeriod] = useState(() => ({ ...presetRange('all', malaysiaDate()), preset: 'all' }))
  const isReturn = kind === 'return'
  const availableRows = isReturn ? agreedProcesses(rows, agreementLinks) : unassignedProcesses(rows, agreementLinks)
  const filteredRows = availableRows.filter((row) => {
    if (period.preset === 'all') return true
    const day = malaysiaDate(row.createdAt)
    return day && day >= period.from && day <= period.to
  })
  const customerLabels = new Map(availableRows.map((row) => [row.customerId, row.customerLabel || '-']))
  const customerLabel = (id) => customerLabels.get(id) ?? (id || '-')
  const table = useTableState({ rows: filteredRows, searchFields: SEARCH_FIELDS, filterKeys: FILTER_KEYS, initialSort: { key: 'createdAt', dir: -1 } })
  const customerIds = [...new Set([...filteredRows.map((row) => row.customerId), ...table.filters.customerId])]
    .sort((a, b) => customerLabel(a).localeCompare(customerLabel(b)))
  const customerFilter = table.filter('customerId', customerIds, customerLabel)
  const selectionTable = {
    ...table,
    search: (query) => { setError(''); table.search(query) },
    filtering: table.filtering || period.preset !== 'all',
    clearFilters: () => {
      setError(''); setSelected([]); table.clearFilters()
      setPeriod({ ...presetRange('all', malaysiaDate()), preset: 'all' })
    },
  }
  const chosen = availableRows.filter((row) => selected.includes(row.id))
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
      let drafts
      if (isReturn) {
        const ids = [...new Set(chosen.map((row) => agreementLinks.find((link) => link.processId === row.id && link.kind === 'rental')?.id))]
        if (ids.some((id) => !id)) throw new Error('Missing rental agreement.')
        const agreements = await Promise.all(ids.map((id) => agreementApi.get(id)))
        drafts = returnAgreementDrafts(chosen, agreements)
      } else {
        const customers = chosen.some((row) => row.customerId) ? await customerApi.list() : []
        drafts = processAgreementDrafts(chosen, customers)
      }
      navigate('/agreement', { state: {
        processAgreementDrafts: drafts,
        agreementKind: kind, agreementMode: kind,
      } })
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
    <TableCard table={selectionTable} label={t(isReturn ? 'process.returnAgreementCreation' : 'process.agreementCreation')} loading={loading} loadingText={t('process.loading')} loadError={loadError} onRetry={onRetry}
      search={{ placeholder: t('process.search'), label: t('process.search') }}
      footerSummary={<ProcessPriceSummary
        rows={table.list}
        period={period}
        query={table.query}
        companies={customerFilter.selected.map(customerLabel)}
      />}
      filters={<>
        <DateRangePicker value={period} max={malaysiaDate()} allowAll onChange={(next) => {
          setPeriod(next); setSelected([]); setError(''); table.setPage(1)
        }} />
        <FilterPill icon={UsersIcon} label={t('process.customer')}
          {...customerFilter} onChange={(ids) => { setError(''); customerFilter.onChange(ids) }} />
      </>}
      count={(count) => t(isReturn ? 'process.agreedCount' : 'process.unassignedCount', { count, selected: chosen.length })}
      empty={{ icon: FileCheckIcon, title: t(isReturn ? 'process.agreedEmpty' : 'process.unassignedEmpty') }} filterEmpty={{ title: t(isReturn ? 'process.agreedEmpty' : 'process.unassignedEmpty') }}
      toolbarActions={<div className="process-toolbar-actions">
        {chosen.length > 0 && <button type="button" className="link-btn" disabled={busy}
          onClick={() => { setSelected([]); setError('') }}>{t('process.clearSelection')}</button>}
        <button type="button" className="btn" onClick={onBack} disabled={busy}>
          <ChevronLeftIcon width={18} height={18} />{t('agreement.back')}
        </button>
        <button type="button" className="btn btn--primary" disabled={!chosen.length || !validSelection || busy} onClick={openAgreement}>
          <FileCheckIcon width={18} height={18} />{t(busy ? 'process.preparingAgreement' : isReturn ? 'agreement.tab.return' : 'nav.agreement')}
        </button>
      </div>}>
      <DataTable columns={[selectionColumn,
        ...(isReturn ? [{ key: 'rentalAgreement', label: t('agreement.tab.rental'), render: (row) =>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 12px' }}>
            {agreementLinks.filter((link) => link.processId === row.id && link.kind === 'rental').map((link) =>
              <Link key={link.id} to={`/agreement?id=${link.id}`} state={{ agreementMode: kind }}
                onClick={(event) => event.stopPropagation()}>{link.number}</Link>)}
          </div> }] : []),
        ...columns.filter((column) => !['action', ...(isReturn ? ['agreements'] : ['returnedAt'])].includes(column.key))]}
        onRowClick={toggleRow}
        rowClassName={(row) => [!busy && !differentCustomer(row) && 'process-row-selectable', selected.includes(row.id) && 'process-row-selected'].filter(Boolean).join(' ')}
        rows={table.rows} sort={table.sort} onSort={table.sortBy} />
    </TableCard>
  </>
}
