import { useCallback, useEffect, useMemo, useState } from 'react'
import BadgeToggle from '../components/BadgeToggle'
import DataTable from '../components/DataTable'
import FilterPill from '../components/FilterPill'
import { Clip } from '../components/TableCells'
import TableCard from '../components/TableCard'
import useActionColumn from '../hooks/useActionColumn'
import Toast from '../components/Toast'
import { BuildingIcon, MachineIcon, TagIcon } from '../components/icons'
import { useLanguage } from '../contexts/LanguageContext'
import { DEMO_MACHINES } from '../demodata/demoMachines'
import { useTableState } from '../hooks/useTableState'
import '../styles/MachinePage.css'
import AddMachinePanel from '../components/machine/AddMachinePanel'

const SEARCH_FIELDS = ['unitNo', 'tesNo', 'supplier', 'typeLabel', 'brand', 'model']
const FILTER_KEYS = ['condition', 'supplier']
const CONDITIONS = ['new', 'used']
const CONDITION_BADGE = { new: 'badge--green', used: 'badge--blue' }

// 18500 → "18,500.00"
const money = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Next free ID, e.g. M-1014 → M-1015
function nextId(list) {
  const max = Math.max(1000, ...list.map((m) => Number(m.id.replace(/\D/g, '')) || 0))
  return `M-${max + 1}`
}

// Design only: search, filters, sort and pages work on the demo list in the browser.
// Machines added with the form appear in the list until the page is reloaded.
// The row action buttons do nothing yet.
export default function MachinePage() {
  const { t } = useLanguage()
  const [machines, setMachines] = useState(DEMO_MACHINES)
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState('')
  const [newId, setNewId] = useState('')
  const hideToast = useCallback(() => setToast(''), [])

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
  const addMachine = (values) => {
    const machine = { id: nextId(machines), ...values }
    const next = [...machines, machine]
    setMachines(next)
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

  // Condition is changed straight from the table; the toast confirms it
  const changeCondition = (machine, condition) => {
    setMachines((list) => list.map((m) => (m.id === machine.id ? { ...m, condition } : m)))
    setToast(t('machine.conditionChanged', { unit: machine.unitNo, condition: t(`machine.condition.${condition}`) }))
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
    useActionColumn((m) => m.unitNo),
  ]

  return (
    <>
      <TableCard
        table={table}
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
      <Toast message={toast} onDone={hideToast} />
    </>
  )
}
