import { DetailRow, DetailSection } from '../../components/DetailList'
import { MachineIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { MACHINE_MONEY, machineMoney } from '../../utils/machines'
import { machineTypeLabel } from '../../utils/machineOptions'

export default function MachineSummary({ machine }) {
  const { t } = useLanguage()
  if (!machine) return null
  const valueOf = (key) => {
    if (key === 'type') return machineTypeLabel(machine.type, t)
    if (key === 'condition') return t(`machine.condition.${machine[key]}`)
    if (MACHINE_MONEY.includes(key)) return machine[key] == null ? '' : `RM ${machineMoney.format(machine[key])}`
    return machine[key]
  }
  return <DetailSection icon={MachineIcon} title={t('addMachine.section.detail')}>
    {['tesNo', 'unitNo', 'type', 'brand', 'model', 'frpValue', 'engineNo', 'serialNo', 'supplier', 'condition', 'cost'].map((key) => <DetailRow key={key} label={t(`machineField.${key}`)} value={valueOf(key)} />)}
  </DetailSection>
}
