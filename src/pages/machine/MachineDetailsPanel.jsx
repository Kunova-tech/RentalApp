import { useState } from 'react'
import { DetailRow, DetailSection } from '../../components/DetailList'
import SidePanel from '../../components/SidePanel'
import { CartIcon, MachineIcon, PencilIcon, WrenchIcon } from '../../components/icons'
import { useLanguage } from '../../components/../contexts/LanguageContext'
import { MACHINE_MONEY, machineMoney } from '../../components/../utils/machines'
import AddMachinePanel from './AddMachinePanel'
import { machineTypeLabel } from '../../utils/machineOptions'

export default function MachineDetailsPanel({ machine, machines, startEditing = false, onClose, onSave }) {
  const { t } = useLanguage()
  const [editing, setEditing] = useState(startEditing)
  if (editing) return (
    <AddMachinePanel
      open
      machine={machine}
      machines={machines}
      onClose={() => setEditing(false)}
      onSaved={async (values) => { await onSave(values); setEditing(false) }}
    />
  )
  const valueOf = (field) => {
    if (field === 'type') return machineTypeLabel(machine.type, t)
    if (field === 'condition') return t(`machine.condition.${machine.condition}`)
    if (MACHINE_MONEY.includes(field)) return machine[field] == null ? '' : `RM ${machineMoney.format(machine[field])}`
    return machine[field]
  }
  const row = (field) => <DetailRow key={field} label={t(`machineField.${field}`)} value={valueOf(field)} copy={['tesNo', 'unitNo', 'engineNo', 'serialNo'].includes(field)} />
  return (
    <SidePanel
      open title={machine.unitNo} icon={MachineIcon}
      onRequestClose={onClose}
      actions={{
        onCancel: onClose,
        cancelLabel: t('form.close'),
        primary: { label: t('machine.edit'), icon: PencilIcon, onClick: () => setEditing(true) },
      }}
    >
      <DetailSection icon={WrenchIcon} tone="teal" title={t('addMachine.section.detail')}>
        <DetailRow label={t('machine.availability')} value={t(`machine.availability.${machine.availability || 'in_stock'}`)} />
        {['tesNo', 'unitNo', 'type', 'brand', 'model', 'frpValue', 'pricePerMonth', 'engineNo', 'serialNo'].map(row)}
      </DetailSection>
      <DetailSection icon={CartIcon} tone="blue" title={t('addMachine.section.purchase')}>
        {['supplier', 'condition', 'cost'].map(row)}
      </DetailSection>
    </SidePanel>
  )
}
