import { useState } from 'react'
import { DetailRow, DetailSection } from '../../components/DetailList'
import SidePanel from '../../components/SidePanel'
import { CartIcon, MachineIcon, PencilIcon, WrenchIcon } from '../../components/icons'
import { useLanguage } from '../../components/../contexts/LanguageContext'
import { MACHINE_MONEY, machineMoney } from '../../components/../utils/machines'
import AddMachinePanel from './AddMachinePanel'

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
    if (field === 'type') return t(`machine.type.${machine.type}`)
    if (field === 'condition') return t(`machine.condition.${machine.condition}`)
    if (MACHINE_MONEY.includes(field)) return machine[field] == null ? '' : `RM ${machineMoney.format(machine[field])}`
    return machine[field]
  }
  const row = (field) => <DetailRow key={field} label={t(`machineField.${field}`)} value={valueOf(field)} copy={['tesNo', 'unitNo', 'engineNo', 'serialNo'].includes(field)} />
  return (
    <SidePanel
      open title={machine.unitNo} icon={MachineIcon}
      onRequestClose={onClose}
      footer={<div className="form-actions">
        <button type="button" className="btn" onClick={onClose}>{t('form.close')}</button>
        <button type="button" className="btn btn--primary" onClick={() => setEditing(true)}><PencilIcon width={18} height={18} />{t('machine.edit')}</button>
      </div>}
    >
      <DetailSection icon={CartIcon} tone="blue" title={t('addMachine.section.purchase')}>
        {['supplier', 'condition', 'cost'].map(row)}
      </DetailSection>
      <DetailSection icon={WrenchIcon} tone="teal" title={t('addMachine.section.detail')}>
        {['type', 'brand', 'model', 'frpValue'].map(row)}
      </DetailSection>
      <DetailSection icon={MachineIcon} tone="violet" title={t('addMachine.numbers')}>
        {['tesNo', 'unitNo', 'engineNo', 'serialNo'].map(row)}
      </DetailSection>
    </SidePanel>
  )
}
