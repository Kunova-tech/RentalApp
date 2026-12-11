import { useEffect, useState } from 'react'
import { machineApi } from '../../api/machineApi'
import DataTable from '../../components/DataTable'
import DateRangePicker, { presetRange } from '../../components/DateRangePicker'
import { useLanguage } from '../../contexts/LanguageContext'
import { formatDate } from '../../utils/dates'
import { malaysiaDate } from '../../utils/processAgreements'

export default function MachinePastServices({ machineId }) {
  const { t } = useLanguage()
  const [records, setRecords] = useState([])
  const [sort, setSort] = useState({ key: 'date', dir: -1 })
  const [period, setPeriod] = useState(() => ({ ...presetRange('all', malaysiaDate()), preset: 'all' }))
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    machineApi.serviceHistory(machineId, signal)
      .then((history) => { if (!signal.aborted) setRecords(history) })
      .catch(() => { if (!signal.aborted) setLoadError(true) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [machineId, retry])

  const columns = [
    { key: 'date', label: t('machine.service.date'), className: 'machine-service-date', sortable: true,
      render: (record) => <time dateTime={record.date}>{formatDate(record.date)}</time> },
    { key: 'remark', label: t('machine.service.remark'), className: 'machine-service-remark keep-case', sortable: true },
  ]
  const visibleRecords = period.preset === 'all' ? records
    : records.filter((record) => record.date >= period.from && record.date <= period.to)
  const sortedRecords = [...visibleRecords].sort((a, b) => sort.dir * a[sort.key].localeCompare(b[sort.key]))
  const sortBy = (key) => setSort((current) => ({
    key,
    dir: current.key === key ? -current.dir : 1,
  }))

  return <div className="side-panel__body machine-service-history">
    <div className="machine-service-history__toolbar">
      <DateRangePicker value={period} onChange={setPeriod} max={malaysiaDate()} allowAll
        label={t('machine.service.date')} disabled={loading || loadError} />
    </div>
    {loading && <p role="status">{t('machine.service.loading')}</p>}
    {loadError && <div>
      <p role="alert">{t('machine.service.loadError')}</p>
      <button type="button" className="btn" onClick={() => {
        setLoading(true)
        setLoadError(false)
        setRetry((attempt) => attempt + 1)
      }}>{t('customer.retry')}</button>
    </div>}
    {!loading && !loadError && <>
      <DataTable columns={columns} rows={sortedRecords} sort={sort} onSort={sortBy} />
      {!visibleRecords.length && <p>{t(records.length ? 'machine.service.noDateMatches' : 'machine.service.empty')}</p>}
    </>}
  </div>
}
