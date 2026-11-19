import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ConfirmDialog from '../components/ConfirmDialog'
import BadgeToggle from '../components/BadgeToggle'
import DataTable from '../components/DataTable'
import FilterPill from '../components/FilterPill'
import { Clip } from '../components/TableCells'
import TableCard from '../components/TableCard'
import useActionColumn from '../hooks/useActionColumn'
import Toast from '../components/Toast'
import { BuildingIcon, MachineIcon, TagIcon, TrashIcon } from '../components/icons'
import { useLanguage } from '../contexts/LanguageContext'
import { machineApi } from '../api/machineApi'
import { useTableState } from '../hooks/useTableState'
import '../styles/MachinePage.css'
import AddMachinePanel from '../components/machine/AddMachinePanel'
import MachineDetailsPanel from '../components/machine/MachineDetailsPanel'

const SEARCH_FIELDS = ['unitNo', 'tesNo', 'supplier', 'typeLabel', 'brand', 'model']
const FILTER_KEYS = ['condition', 'supplier']
const CONDITIONS = ['new', 'used']
const CONDITION_BADGE = { new: 'badge--green', used: 'badge--blue' }

// 18500 → "18,500.00"
const money = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function MachinePage() {
  const { t } = useLanguage()
  const [machines, setMachines] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reload, setReload] = useState(0)
  const [viewing, setViewing] = useState(null)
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
    machineApi.list(controller.signal)
      .then((list) => { if (!controller.signal.aborted) setMachines(list) })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])

  // The "just added" highlight fades after a few seconds
  useEffect(() => {
    if (!newId) return
    const timer = setTimeout(() => setNewId(''), 3000)
    return () => clearTimeout(timer)
  }, [newId])

  // Every machine with its type name in the current language (for search and sort)
  const withLabels = useCallback((list) => list.map((m) => ({ ...m, typeLabel: t(`machine.type.${m.type}`) })), [t])
  const all = useMemo(() => withLabels(machines), [machines, withLabels])

  const table = useTableState({
    rows: all,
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
    table.showRow(machine.id, withLabels(next))
    setNewId(machine.id)
    setAdding(false)
    setToast(t('addMachine.saved', { unit: machine.unitNo }))
  }

  const conditionChoices = CONDITIONS.map((c) => ({
    value: c,
    label: t(`machine.condition.${c}`),
    badge: CONDITION_BADGE[c],
  }))

  const updateMachine = async (id, values) => {
    const updated = await machineApi.update(id, values)
    setMachines((list) => list.map((m) => m.id === id ? updated : m))
    setNewId(id)
    setUndo(null)
    setToast(t('editMachine.saved', { unit: updated.unitNo }))
  }
  const viewed = viewing && all.find((m) => m.id === viewing.id)

  const changeCondition = async (machine, condition) => {
    if (mutation.current) return
    mutation.current = true
    setBusyId(machine.id)
    try {
      const updated = await machineApi.condition(machine.id, condition)
      setMachines((list) => list.map((m) => m.id === machine.id ? updated : m))
      setUndo(null)
      setToast(t('machine.conditionChanged', { unit: machine.unitNo, condition: t(`machine.condition.${condition}`) }))
    } catch {
      setUndo(null)
      setToast(t('machine.error.condition'))
    } finally {
      mutation.current = false
      setBusyId('')
    }
  }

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
    } catch {
      setUndo(null)
      setToast(t('machine.error.delete'))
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
    { key: 'unitNo', label: t('machine.col.unitNo'), sortable: true, className: 'code-cell machine-unit' },
    { key: 'tesNo', label: t('machine.col.tesNo'), sortable: true, priority: 'wide', className: 'code-cell' },
    {
      key: 'supplier',
      label: t('machine.col.supplier'),
      sortable: true,
      className: 'machine-supplier',
      render: (m) => <Clip text={m.supplier} />,
    },
    {
      key: 'condition',
      label: t('machine.col.condition'),
      priority: 'p2',
      render: (m) => (
        <BadgeToggle
          value={m.condition}
          disabled={Boolean(busyId)}
          options={conditionChoices}
          label={t('machine.conditionOf', { unit: m.unitNo })}
          switchTo={(next) => t('machine.switchTo', { condition: next })}
          onChange={(condition) => changeCondition(m, condition)}
        />
      ),
    },
    {
      key: 'typeLabel',
      label: t('machine.col.type'),
      sortable: true,
      priority: 'wide',
      render: (m) => <Clip text={m.typeLabel} />,
    },
    {
      key: 'brand',
      label: t('machine.col.brand'),
      sortable: true,
      priority: 'p3',
      render: (m) => <Clip text={m.brand} />,
    },
    {
      key: 'model',
      label: t('machine.col.model'),
      sortable: true,
      priority: 'p3',
      render: (m) => <Clip text={m.model} />,
    },
    {
      key: 'cost',
      label: t('machine.col.cost'),
      sortable: true,
      align: 'right',
      priority: 'p2',
      render: (m) => money.format(m.cost),
    },
    useActionColumn((m) => m.unitNo, {
      view: (m) => { if (!mutation.current) setViewing({ id: m.id, editing: false, opened: Date.now() }) },
      edit: (m) => { if (!mutation.current) setViewing({ id: m.id, editing: true, opened: Date.now() }) },
      remove: (m) => { if (!mutation.current) setDeleting(m) },
    }),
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
            <FilterPill
              icon={TagIcon}
              label={t('machine.col.condition')}
              {...table.filter('condition', CONDITIONS, (v) => t(`machine.condition.${v}`))}
            />
            <FilterPill
              icon={BuildingIcon}
              label={t('machine.col.supplier')}
              {...table.filter('supplier', [...new Set(machines.map((m) => m.supplier))].sort())}
            />
          </>
        }
        count={(n) => (n === 1 ? t('machine.countOne') : t('machine.count', { count: n }))}
        addLabel={t('machine.add')}
        onAdd={() => setAdding(true)}
        empty={{ icon: MachineIcon, title: t('machine.empty.title'), text: t('machine.empty.text') }}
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
      <AddMachinePanel open={adding} machines={machines} onClose={() => setAdding(false)} onSaved={addMachine} />
      {viewed && <MachineDetailsPanel
        key={`${viewing.id}-${viewing.opened}`}
        machine={viewed} machines={machines} startEditing={viewing.editing}
        onClose={() => setViewing(null)} onSave={(values) => updateMachine(viewing.id, values)}
      />}
      <ConfirmDialog
        open={Boolean(deleting)} icon={TrashIcon} confirmIcon={TrashIcon}
        title={t('deleteMachine.title')} text={t('deleteMachine.text')}
        keepLabel={t('form.cancel')} confirmLabel={busyId ? t('machine.deleting') : t('deleteMachine.confirm')}
        busy={Boolean(busyId)} onKeep={() => setDeleting(null)} onConfirm={deleteMachine}
      >
        {deleting && <div><strong>{deleting.unitNo}</strong><div className="sub">{deleting.tesNo} · {deleting.brand} {deleting.model}</div></div>}
      </ConfirmDialog>
      <Toast message={toast} onDone={hideToast} action={undo ? { label: t('toast.undo'), onClick: undoDelete } : undefined} />
    </>
  )
}
