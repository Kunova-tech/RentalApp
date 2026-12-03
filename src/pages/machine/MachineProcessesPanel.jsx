import { useEffect, useState } from 'react'
import { processApi } from '../../api/processApi'
import DataTable from '../../components/DataTable'
import DateRangePicker, { presetRange } from '../../components/DateRangePicker'
import FilterPill from '../../components/FilterPill'
import HoverTip from '../../components/HoverTip'
// import StatusFilter from '../../components/StatusFilter'
import TableCard from '../../components/TableCard'
import { Clip } from '../../components/TableCells'
import { BuildingIcon, RefreshIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useTableState } from '../../hooks/useTableState'
import { displayNameOf } from '../../utils/customers'
import { formatDate, formatHoverTime } from '../../utils/dates'
import { machineMoney } from '../../utils/machines'
import { malaysiaDate } from '../../utils/processAgreements'
import ProcessPriceSummary from '../process/ProcessPriceSummary'

const FILTER_KEYS = ['customerId']
const SEARCH_FIELDS = []
const allDates = () => ({ ...presetRange('all', malaysiaDate()), preset: 'all' })

export default function MachineProcessesPanel({ machineId, closeButton }) {
  const { t, lang } = useLanguage()
  const [processes, setProcesses] = useState([])
  const [period, setPeriod] = useState(allDates)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(() => {
      processApi.forMachine(machineId, signal)
        .then((rows) => { if (!signal.aborted) setProcesses(rows) })
        .catch(() => { if (!signal.aborted) setError(true) })
        .finally(() => { if (!signal.aborted) setLoading(false) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [machineId, retry])

  const dateFiltered = period.preset !== 'all'
  const rows = processes.map((process) => ({
    ...process,
    customerLabel: (process.customer && displayNameOf(process.customer)) || t('machine.processNoCustomer'),
    createdDay: malaysiaDate(process.createdAt),
  }))
  const datedRows = dateFiltered ? rows.filter(({ createdDay }) =>
    createdDay && createdDay >= period.from && createdDay <= period.to) : rows
  const table = useTableState({
    rows: datedRows, searchFields: SEARCH_FIELDS, filterKeys: FILTER_KEYS, initialSort: { key: 'createdAt', dir: -1 },
    initialFilters: { status: ['enable'] },
  })
  const customers = new Map(rows.map(({ customerId, customerLabel }) => [customerId, customerLabel]))
  const customerIds = [...customers.keys()].sort((a, b) => customers.get(a).localeCompare(customers.get(b), lang))
  const customerFilter = table.filter('customerId', customerIds, (id) => customers.get(id))
  const filteredTable = {
    ...table,
    total: rows.length,
    filtering: dateFiltered || table.filtering,
    clearFilters: () => { table.clearFilters(); setPeriod(allDates()) },
  }
  const columns = [
    { key: 'processNumber', label: t('process.id'), sortable: true },
    { key: 'customerLabel', label: t('process.customer'), sortable: true, render: (row) => <Clip text={row.customerLabel} tip /> },
    { key: 'createdAt', label: t('customer.col.createdAt'), sortable: true, render: (row) => row.createdAt
      ? <HoverTip tip={formatHoverTime(row.createdAt, 'Asia/Kuala_Lumpur')}><time dateTime={row.createdAt}>{formatDate(row.createdDay)}</time></HoverTip> : '-' },
    { key: 'rentalDate', label: t('process.rentalDate'), sortable: true, render: (row) => formatDate(row.rentalDate) || '-' },
    { key: 'endDate', label: t('process.endDate'), sortable: true, render: (row) => formatDate(row.endDate) || '-' },
    { key: 'price', label: t('process.price'), sortable: true, align: 'right',
      render: (row) => row.price == null ? '-' : `RM ${machineMoney.format(row.price)}` },
  ]

  return <section className="side-panel__companion machine-processes" aria-labelledby="machine-processes-title">
    <header className="side-panel__head">
      <span className="side-panel__icon" aria-hidden="true"><RefreshIcon width={24} height={24} /></span>
      <div className="side-panel__titles"><h2 id="machine-processes-title">{t('machine.processHistory')}</h2></div>
      {closeButton}
    </header>
    <div className="side-panel__body">
      <TableCard table={filteredTable} label={t('machine.processHistory')} loading={loading} loadingText={t('process.loading')}
        loadError={error ? t('machine.processLoadError') : ''} onRetry={() => { setLoading(true); setError(false); setRetry((n) => n + 1) }}
        count={(count) => t('process.count', { count })}
        filters={<>
          {/* <StatusFilter table={table} /> */}
          <FilterPill icon={BuildingIcon} label={t('process.customer')} {...customerFilter} />
          <div className="machine-processes__date">
            <span>{t('customer.col.createdAt')}</span>
            <DateRangePicker value={period} max={malaysiaDate()} allowAll disabled={loading || error}
              onChange={(next) => { setPeriod(next); table.setPage(1) }} />
          </div>
        </>}
        empty={{ icon: RefreshIcon, title: t('process.empty') }}
        filterEmpty={{ title: t('filter.noResults.title'), text: t('filter.noResults.text') }}>
        <DataTable className="machine-processes__table" columns={columns} rows={table.rows} sort={table.sort} onSort={table.sortBy} />
      </TableCard>
    </div>
    {!loading && !error && <footer className="side-panel__foot">
      <ProcessPriceSummary rows={table.list} period={period} companies={customerFilter.selected.map((id) => customers.get(id))} />
    </footer>}
  </section>
}
