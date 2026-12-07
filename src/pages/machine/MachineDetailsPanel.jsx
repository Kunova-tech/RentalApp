import { useState } from 'react'
import { DetailRow, DetailSection } from '../../components/DetailList'
import SidePanel from '../../components/SidePanel'
import { CartIcon, MachineIcon, PencilIcon, WrenchIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { formatMachinePurchaseDate, MACHINE_MONEY, machineMoney } from '../../utils/machines'
import AddMachinePanel from './AddMachinePanel'
import { machineTypeLabel } from '../../utils/machineOptions'
import { malaysiaDate } from '../../utils/processAgreements'
import { canAccess } from '../../utils/permissions'
import MachineProcessesPanel from './MachineProcessesPanel'

export default function MachineDetailsPanel({ machine, machines, startEditing = false, onClose, onSave }) {
  const { t, lang } = useLanguage()
  const { user } = useAuth()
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
    if (field === 'type') return machineTypeLabel(machine.type)
    if (field === 'condition') return t(`machine.condition.${machine.condition}`)
    if (field === 'purchaseDate') return formatMachinePurchaseDate(machine.purchaseDate, malaysiaDate(), lang)
    // if (field === 'rentalRevenue') return `RM ${machineMoney.format(machine.rentalRevenue ?? 0)}`
    if (MACHINE_MONEY.includes(field)) return machine[field] == null ? '' : `RM ${machineMoney.format(machine[field])}`
    return machine[field]
  }
  const row = (field) => <DetailRow key={field} label={t(`machineField.${field}`)} value={valueOf(field)} copy={['tesNo', 'unitNo', 'engineNo', 'serialNo'].includes(field)} />
  return (
    <SidePanel
      open title={machine.unitNo} icon={MachineIcon}
      onRequestClose={onClose}
      renderCompanion={canAccess(user, 'machineRentalHistory')
        ? (closeButton) => <MachineProcessesPanel machineId={machine.id} closeButton={closeButton} />
        : undefined}
      actions={{
        onCancel: onClose,
        cancelLabel: t('form.close'),
        primary: onSave ? { label: t('machine.edit'), icon: PencilIcon, onClick: () => setEditing(true) } : undefined,
      }}
    >
      <DetailSection icon={WrenchIcon} tone="teal" title={t('addMachine.section.detail')} className="detail-section--paired detail-section--lead-row">
        <DetailRow label={t('machine.availability')} value={t(`machine.availability.${machine.availability || 'in_stock'}`)} />
        {['tesNo', 'unitNo', 'type', 'frpValue', 'brand', 'model', 'engineNo', 'serialNo'].map(row)}
      </DetailSection>
      <DetailSection icon={CartIcon} tone="blue" title={t('addMachine.section.purchase')}>
        {['supplier', 'purchaseDate', 'condition', 'cost', 
          // 'rentalRevenue'
          ].map(row)}
      </DetailSection>
    </SidePanel>
  )
}
