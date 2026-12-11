import { useRef, useState } from 'react'
import { machineApi } from '../../api/machineApi'
import FormField from '../../components/FormField'
import RentalDateField from '../../components/RentalDateField'
import SidePanel from '../../components/SidePanel'
import { PlusIcon, WrenchIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { validDateOnly } from '../../utils/dates'
import { malaysiaDate } from '../../utils/processAgreements'

export default function MachineServiceHistoryPanel({ machine, onClose, onSaved }) {
  const { t } = useLanguage()
  const [date, setDate] = useState(malaysiaDate)
  const [remark, setRemark] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const pendingSave = useRef(false)
  const canSave = validDateOnly(date) && Boolean(remark.trim())

  const save = async (event) => {
    event.preventDefault()
    if (pendingSave.current || !canSave) return
    pendingSave.current = true
    setSaving(true)
    setSaveError(false)
    try {
      await machineApi.addServiceRecord(machine.id, { date, remark: remark.trim() })
    } catch {
      setSaveError(true)
      return
    } finally {
      pendingSave.current = false
      setSaving(false)
    }
    onSaved()
  }

  return <SidePanel open title={t('machine.serviceHistory')} subtitle={machine.unitNo}
    icon={WrenchIcon} onRequestClose={() => { if (!pendingSave.current) onClose() }}>
    <form className="machine-service-form" onSubmit={save}>
      <RentalDateField id="machine-service-date" label={t('machine.service.date')} value={date}
        min="1000-01-01" disabled={saving} required
        onChange={(event) => { setDate(event.target.value); setSaveError(false) }} />
      <FormField id="machine-service-remark" label={t('machine.service.remark')} value={remark}
        multiline maxLength={1000} required disabled={saving}
        onChange={(event) => { setRemark(event.target.value); setSaveError(false) }} />
      <div className="machine-service-form__actions">
        <button type="submit" className="btn btn--primary" disabled={!canSave || saving}>
          <PlusIcon width={18} height={18} />{t(saving ? 'machine.service.saving' : 'machine.service.add')}
        </button>
        {saveError && <span role="alert">{t('machine.service.saveError')}</span>}
      </div>
    </form>
  </SidePanel>
}
