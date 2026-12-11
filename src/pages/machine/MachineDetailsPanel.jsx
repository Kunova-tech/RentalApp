import { useState } from 'react'
import { DetailRow, DetailSection } from '../../components/DetailList'
import SidePanel from '../../components/SidePanel'
import { CartIcon, MachineIcon, PencilIcon, RefreshIcon, WrenchIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import { formatMachinePurchaseDate, MACHINE_MONEY, machineMoney } from '../../utils/machines'
import AddMachinePanel from './AddMachinePanel'
import { machineTypeLabel } from '../../utils/machineOptions'
import { malaysiaDate } from '../../utils/processAgreements'
import { canAccess } from '../../utils/permissions'
import MachineProcessesPanel from './MachineProcessesPanel'
import MachinePastServices from './MachinePastServices'

export default function MachineDetailsPanel({ machine, machines, startEditing = false, onClose, onSave }) {
  const { t, lang } = useLanguage()
  const { user } = useAuth()
  const [editing, setEditing] = useState(startEditing)
  const [historyTab, setHistoryTab] = useState('rental')
  const canViewRental = canAccess(user, 'machineRentalHistory')
  const canViewServices = canAccess(user, 'machine')
  const canSwitchHistory = canViewRental && canViewServices
  const showRental = canViewRental && (!canSwitchHistory || historyTab === 'rental')
  const historyTitle = t(showRental ? 'machine.processHistory' : 'machine.service.records')
  const nextHistoryTitle = t(showRental ? 'machine.service.records' : 'machine.processHistory')
  if (editing) return (
    <AddMachinePanel
      open
      machine={machine}
      machines={machines}
      onClose={onClose}
      onSaved={async (values) => {
        await onSave(values)
        onClose()
      }}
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
      renderCompanion={canViewRental || canViewServices
        ? (closeButton) => <section className={`side-panel__companion${showRental ? ' machine-processes' : ''}`} aria-labelledby="machine-history-title">
          <header className="side-panel__head">
            <span className="side-panel__icon" aria-hidden="true">
              {showRental ? <RefreshIcon width={24} height={24} /> : <WrenchIcon width={24} height={24} />}
            </span>
            <div className="side-panel__titles"><h2 id="machine-history-title">{historyTitle}</h2></div>
            {canSwitchHistory && <button type="button" className="btn machine-history-switch"
              aria-controls="machine-history-panel"
              onClick={() => setHistoryTab(showRental ? 'service' : 'rental')}>
              {nextHistoryTitle}
            </button>}
            {closeButton}
          </header>
          <div className="machine-history-content" id="machine-history-panel">
            {showRental ? <MachineProcessesPanel machineId={machine.id} /> : <MachinePastServices machineId={machine.id} />}
          </div>
        </section>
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
