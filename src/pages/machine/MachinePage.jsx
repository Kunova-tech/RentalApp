import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ConfirmDialog from '../../components/ConfirmDialog'
import DataTable from '../../components/DataTable'
import Dropdown from '../../components/Dropdown'
import FilterPill from '../../components/FilterPill'
import { Clip } from '../../components/TableCells'
import TableCard from '../../components/TableCard'
import RowActions from '../../components/RowActions'
import Toast from '../../components/Toast'
import { BuildingIcon, EyeIcon, MachineIcon, PencilIcon, TagIcon, TrashIcon, WrenchIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { canAccess } from '../../utils/permissions'
import { machineApi } from '../../api/machineApi'
import { machineTypeLabel } from '../../utils/machineOptions'
import { formatMachinePurchaseDate } from '../../utils/machines'
import { malaysiaDate } from '../../utils/processAgreements'
import { useTableState } from '../../hooks/useTableState'
import '../../styles/MachinePage.css'
import AddMachinePanel from './AddMachinePanel'
import MachineDetailsPanel from './MachineDetailsPanel'
import MachineServiceHistoryPanel from './MachineServiceHistoryPanel'

const SEARCH_FIELDS = ['unitNo', 'tesNo', 'supplier', 'typeLabel', 'brand', 'model', 'engineNo', 'serialNo']
const FILTER_KEYS = ['condition', 'supplier']
const CONDITIONS = ['new', 'used']
const AVAILABILITY_STATES = ['in_stock', 'rented_out', 'checking', 'scrap']

function matchesAvailability(machine, filter) {
  const availability = machine.availability || 'in_stock'
  if (filter === 'all') return true
  if (filter === 'default') return availability !== 'scrap'
  return availability === filter
}


export default function MachinePage() {
  const { t, lang } = useLanguage()
  const { user } = useAuth()
  const canView = canAccess(user, 'machine')
  const canCreate = canAccess(user, 'machine', 'create')
  const canEdit = canAccess(user, 'machine', 'edit')
  const canDelete = canAccess(user, 'machine', 'delete')
  const today = malaysiaDate()
  const [machines, setMachines] = useState([])
  const [availabilityFilter, setAvailabilityFilter] = useState('default')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reload, setReload] = useState(0)
  const [viewing, setViewing] = useState(null)
  const [serviceMachine, setServiceMachine] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [undo, setUndo] = useState(null)
  const mutation = useRef(false)
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState('')
  const [newId, setNewId] = useState('')
  const hideToast = useCallback(() => {
    if (mutation.current) return
    setToast('')
    setUndo(null)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    // Let StrictMode finish its initial cleanup before starting the request.
    const timer = setTimeout(() => {
      machineApi.list(controller.signal)
        .then((list) => { if (!controller.signal.aborted) setMachines(list) })
        .catch(() => { if (!controller.signal.aborted) setLoadError(true) })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [reload])

  useEffect(() => {
    const refresh = () => setReload((n) => n + 1)
    const timer = setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])

  // The "just added" highlight fades after a few seconds
  useEffect(() => {
    if (!newId) return
    const timer = setTimeout(() => setNewId(''), 3000)
    return () => clearTimeout(timer)
  }, [newId])

  // Use the same English type names for display, search, and sorting.
  const withLabels = useCallback((list) => list.map((m) => ({
    ...m,
    typeLabel: machineTypeLabel(m.type),
  })), [])
  const all = useMemo(() => withLabels(machines), [machines, withLabels])
  const visibleMachines = useMemo(() => all.filter((machine) => matchesAvailability(machine, availabilityFilter)), [all, availabilityFilter])

  const table = useTableState({
    rows: visibleMachines,
    searchFields: SEARCH_FIELDS,
    filterKeys: FILTER_KEYS,
    initialSort: { key: 'unitNo', dir: 1 },
  })

  // Add the new machine and jump to the page where it lands, highlighted
  const addMachine = async (values) => {
    const machine = await machineApi.create(values)
    const next = [...machines, machine]
    setMachines((list) => [...list, machine])
    setUndo(null)
    const nextFilter = matchesAvailability(machine, availabilityFilter) ? availabilityFilter : 'default'
    setAvailabilityFilter(nextFilter)
    table.showRow(machine.id, withLabels(next.filter((row) => matchesAvailability(row, nextFilter))))
    setNewId(machine.id)
    setAdding(false)
    setToast(t('addMachine.saved', { unit: machine.unitNo }))
  }

  const updateMachine = async (id, values) => {
    const updated = await machineApi.update(id, values)
    setMachines((list) => list.map((m) => m.id === id ? updated : m))
    setNewId(id)
    setUndo(null)
    setToast(t('editMachine.saved', { unit: updated.unitNo }))
  }
  const viewed = viewing && all.find((m) => m.id === viewing.id)

  const deleteMachine = async () => {
    if (!deleting || mutation.current) return
    mutation.current = true
    setBusyId(deleting.id)
    try {
      await machineApi.remove(deleting.id)
      setMachines((list) => list.filter((m) => m.id !== deleting.id))
      setUndo(deleting)
      setToast(t('deleteMachine.done', { unit: deleting.unitNo }))
      if (viewing?.id === deleting.id) setViewing(null)
      setDeleting(null)
    } catch (error) {
      setUndo(null)
      if (error.fields?.activeRental) {
        setMachines((list) => list.map((machine) => machine.id === deleting.id ? { ...machine, hasActiveRental: true } : machine))
        setDeleting(null)
      }
      setToast(t(error.fields?.activeRental ? 'deleteMachine.activeRental' : 'machine.error.delete'))
    } finally {
      mutation.current = false
      setBusyId('')
    }
  }

  const undoDelete = async () => {
    if (!undo || mutation.current) return
    mutation.current = true
    setBusyId(undo.id)
    try {
      const restored = await machineApi.restore(undo.id)
      setMachines((list) => [...list, restored])
      setUndo(null)
      setNewId(restored.id)
      setToast(t('deleteMachine.restored', { unit: restored.unitNo }))
    } catch {
      setToast(t('machine.error.restore'))
    } finally {
      mutation.current = false
      setBusyId('')
    }
  }

  const columns = [
    { key: 'tesNo', label: t('machine.col.tesNo'), sortable: true, className: 'code-cell' },
    { key: 'unitNo', label: t('machine.col.unitNo'), sortable: true, className: 'code-cell machine-unit' },
    { key: 'typeLabel', label: t('machine.col.type'), sortable: true, priority: 'p2', render: (m) => <Clip text={m.typeLabel} /> },
    { key: 'brand', label: t('machine.col.brand'), sortable: true, priority: 'p3', render: (m) => <Clip text={m.brand} /> },
    { key: 'model', label: t('machine.col.model'), sortable: true, priority: 'p3', render: (m) => <Clip text={m.model} /> },
    { key: 'supplier', label: t('machine.col.supplier'), sortable: true, priority: 'p3', className: 'machine-supplier', render: (m) => <Clip text={m.supplier} /> },
    { key: 'purchaseDate', label: t('machineField.purchaseDate'), sortable: true, priority: 'p2',
      render: (m) => <Clip text={formatMachinePurchaseDate(m.purchaseDate, today, lang)} /> },
    { key: 'availability', label: t('machine.availability'), sortable: true, render: (m) => {
      const availability = m.availability || 'in_stock'
      const tone = { in_stock: 'green', rented_out: 'blue', checking: 'orange', scrap: 'red' }[availability] || 'grey'
      return <span className={`badge badge--dot badge--${tone}`}>{t(`machine.availability.${availability}`)}</span>
    } },
    { key: 'action', label: t('table.action'), className: 'action-col', render: (m) => (
      <RowActions label={m.unitNo} actions={[
        { label: t('row.view'), icon: EyeIcon, onClick: () => {
          if (!mutation.current) setViewing({ id: m.id, editing: false, opened: Date.now() })
        } },
        canCreate && { label: t('machine.serviceHistory'), icon: WrenchIcon, onClick: () => setServiceMachine(m) },
        canEdit && { label: t('row.edit'), icon: PencilIcon, onClick: () => {
          if (!mutation.current) setViewing({ id: m.id, editing: true, opened: Date.now() })
        } },
        canDelete && { label: t('row.delete'), icon: TrashIcon, danger: true,
          disabled: m.hasActiveRental || m.availability === 'rented_out', disabledReason: t('deleteMachine.activeRental'), onClick: () => {
          if (!mutation.current) setDeleting(m)
        } },
      ].filter(Boolean)} />
    ) },
  ]

  return (
    <>
      <TableCard
        table={table}
        loading={loading}
        loadingText={t('machine.loading')}
        loadError={loadError ? t('machine.error.load') : ''}
        onRetry={() => { setLoading(true); setLoadError(false); setReload((n) => n + 1) }}
        label={t('nav.machine')}
        search={{ placeholder: t('machine.search'), label: t('machine.searchLabel') }}
        filters={
          <>
            <Dropdown
              filterIcon={MachineIcon}
              aria-label={t('machine.availability')}
              value={availabilityFilter}
              onChange={(event) => {
                setAvailabilityFilter(event.target.value)
                table.setPage(1)
              }}
            >
              <option value="default">{t('machine.filter.default')}</option>
              <option value="all">{t('machine.filter.all')}</option>
              {AVAILABILITY_STATES.map((state) => (
                <option key={state} value={state}>{t(`machine.availability.${state}`)}</option>
              ))}
            </Dropdown>
            <FilterPill
              icon={TagIcon}
              label={t('machine.col.condition')}
              {...table.filter('condition', CONDITIONS, (v) => t(`machine.condition.${v}`))}
            />
            <FilterPill
              icon={BuildingIcon}
              label={t('machine.col.supplier')}
              {...table.filter('supplier', [...new Set(all.map((m) => m.supplier))].sort())}
            />
          </>
        }
        count={(n) => (n === 1 ? t('machine.countOne') : t('machine.count', { count: n }))}
        addLabel={canCreate ? t('machine.add') : undefined}
        onAdd={() => setAdding(true)}
        empty={all.length > 0
          ? { icon: MachineIcon, title: t('machine.filterEmpty.title'), text: t('machine.filter.noAvailability') }
          : { icon: MachineIcon, title: t('machine.empty.title'), text: t('machine.empty.text') }}
        filterEmpty={{ title: t('machine.filterEmpty.title'), text: t('machine.filterEmpty.text') }}
      >
        <DataTable
          className="machine-table"
          columns={columns}
          rows={table.rows}
          sort={table.sort}
          onSort={table.sortBy}
          highlightId={newId}
        />
      </TableCard>

      {/* Outside the card: its blur effect would otherwise pin these to the card */}
      <AddMachinePanel open={canCreate && adding} machines={machines} onClose={() => setAdding(false)} onSaved={addMachine} />
      {viewed && <MachineDetailsPanel
        key={`${viewing.id}-${viewing.opened}-${canEdit}`}
        machine={viewed} machines={machines} startEditing={canEdit && viewing.editing}
        onClose={() => setViewing(null)} onSave={canEdit ? (values) => updateMachine(viewing.id, values) : undefined}
      />}
      {canCreate && serviceMachine && <MachineServiceHistoryPanel
        key={serviceMachine.id} machine={serviceMachine} onClose={() => setServiceMachine(null)}
        onSaved={() => {
          setServiceMachine(null)
          setUndo(null)
          setToast(t('machine.service.saved'))
        }}
      />}
      <ConfirmDialog
        open={canDelete && Boolean(deleting)} icon={TrashIcon} confirmIcon={TrashIcon}
        title={t('deleteMachine.title')} text={t('deleteMachine.text')}
        keepLabel={t('form.cancel')} confirmLabel={busyId ? t('machine.deleting') : t('deleteMachine.confirm')}
        busy={Boolean(busyId)} onKeep={() => setDeleting(null)} onConfirm={deleteMachine}
      >
        {deleting && <div><strong>{deleting.unitNo}</strong><div className="sub">{deleting.tesNo} · {deleting.brand} {deleting.model}</div></div>}
      </ConfirmDialog>
      <Toast message={toast} onDone={hideToast} action={canDelete && undo ? { label: t('toast.undo'), onClick: undoDelete } : undefined} />
    </>
  )
}
