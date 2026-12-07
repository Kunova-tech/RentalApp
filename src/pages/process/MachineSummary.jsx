import { DetailRow, DetailSection } from '../../components/DetailList'
import { WrenchIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { MACHINE_MONEY, machineMoney } from '../../utils/machines'
import { machineTypeLabel } from '../../utils/machineOptions'

export default function MachineSummary({ machine }) {
  const { t } = useLanguage()
  if (!machine) return null
  const valueOf = (key) => {
    if (key === 'type') return machineTypeLabel(machine.type)
    if (key === 'condition') return t(`machine.condition.${machine[key]}`)
    if (MACHINE_MONEY.includes(key)) return machine[key] == null ? '' : `RM ${machineMoney.format(machine[key])}`
    return machine[key]
  }
  return <DetailSection icon={WrenchIcon} tone="teal"
    title={t('addMachine.section.detail')} className="detail-section--paired">
    {['tesNo', 'unitNo', 'type', 'brand', 'model', 'frpValue', 'engineNo', 'serialNo',
    //  'supplier', 'condition', 'cost'
    ].map((key) =>
      <DetailRow key={key} label={t(`machineField.${key}`)} value={valueOf(key)}
        copy={['tesNo', 'unitNo', 'engineNo', 'serialNo'].includes(key)} />)}
  </DetailSection>
}
