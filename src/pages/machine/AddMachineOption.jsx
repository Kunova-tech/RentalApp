import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertIcon, CheckIcon, CloseIcon, PlusIcon, TagIcon, TrashIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import { machineTypeLabel } from '../../utils/machineOptions'

const MAX_ROWS = 10
let nextRowId = 1
const newRow = () => ({ id: nextRowId++, en: '' })

// Shared dialog for adding reusable Type, Brand and Model names.
export default function AddMachineOption({ kind = 'type', options = [], loading, loadError, onRetry, existingNames, onAdd, onDelete, onCancel }) {
  const { t } = useLanguage()
  const [rows, setRows] = useState(() => [newRow()])
  const [errors, setErrors] = useState({}) // "<row id>-en" → message
  const boxRef = useRef(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [notice, setNotice] = useState('')
  const savingRef = useRef(false)
  const fieldName = t(`machineField.${kind}`)
  const focusNext = useRef('')
  const canAdd = Boolean(onAdd)

  const inputId = (row, lang) => `machine-type-${row.id}-${lang}`
  const firstInputId = inputId(rows[0], 'en')

  useEffect(() => {
    if (notice && !saving) document.getElementById(firstInputId)?.focus()
  }, [notice, saving, firstInputId])

  // Focus the first box on open, and a row's English box after adding / removing rows
  useEffect(() => {
    const id = focusNext.current || inputId(rows[0], 'en')
    focusNext.current = ''
    if (canAdd) document.getElementById(id)?.focus()
    else boxRef.current.querySelector('button:not(:disabled)')?.focus()
  }, [rows.length, canAdd]) // eslint-disable-line react-hooks/exhaustive-deps

  const change = (row, lang, value) => {
    setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, [lang]: value } : r)))
    const key = `${row.id}-${lang}`
    if (errors[key]) setErrors((er) => ({ ...er, [key]: '' }))
  }

  const addRow = () => {
    const row = newRow()
    focusNext.current = inputId(row, 'en')
    setRows((rs) => [...rs, row])
  }

  const removeRow = (index) => {
    const before = rows[index - 1] ?? rows[index + 1]
    focusNext.current = inputId(before, 'en')
    setRows((rs) => rs.filter((_, i) => i !== index))
  }

  const submit = async () => {
    if (!onAdd || savingRef.current || loading || loadError) return
    const found = {}
    const seen = new Set()
    const filled = rows.filter((r) => r.en.trim())
    const check = filled.length ? filled : rows.slice(0, 1)
    for (const row of check) {
      for (const lang of ['en']) {
        const v = row[lang].trim()
        const key = `${row.id}-${lang}`
        if (!v) found[key] = t('machineOption.required')
        else if (existingNames.has(v.toLowerCase())) found[key] = t('machineOption.taken')
        else if (seen.has(v.toLowerCase())) found[key] = t('machineType.twice')
        seen.add(v.toLowerCase())
      }
    }
    setErrors(found)
    const first = Object.keys(found).find((k) => found[k])
    if (first) {
      const [id, lang] = first.split('-')
      document.getElementById(`machine-type-${id}-${lang}`)?.focus()
      return
    }
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    try { await onAdd(filled.map((r) => ({ en: r.en.trim() }))) }
    catch { setSaveError(t('machineOption.saveError')) }
    finally { savingRef.current = false; setSaving(false) }
  }

  const removeOption = async (name) => {
    if (!onDelete || savingRef.current || loading || loadError) return
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    setNotice('')
    try {
      await onDelete(name)
      setNotice(t('machineOption.deleted', { name: kind === 'type' ? machineTypeLabel(name) : name }))
    } catch { setSaveError(t('machineOption.deleteError')) }
    finally { savingRef.current = false; setSaving(false) }
  }

  const onKeyDown = (e) => {
    // Keys stop here so the side panel behind doesn't react (e.g. close on Escape)
    e.stopPropagation()
    if (savingRef.current) {
      if (e.key === 'Escape') e.preventDefault()
      return
    }
    if (e.key === 'Escape') onCancel()
    else if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault()
      submit()
    } else if (e.key === 'Tab') {
      // Keep focus inside the dialog
      const items = [...boxRef.current.querySelectorAll('input:not(:disabled), button:not(:disabled)')]
      const i = items.indexOf(document.activeElement)
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length
      e.preventDefault()
      items[next]?.focus()
    }
  }

  const count = rows.filter((r) => r.en.trim()).length

  const input = (row, index, lang) => {
    const key = `${row.id}-${lang}`
    const id = inputId(row, lang)
    const label = fieldName
    return (
      <div className={`form-field type-dialog__cell${errors[key] ? ' form-field--invalid' : ''}`}>
        <input
          id={id}
          aria-label={rows.length > 1 ? t('machineType.rowLabel', { name: label, n: index + 1 }) : label}
          aria-invalid={errors[key] ? 'true' : undefined}
          aria-describedby={errors[key] ? `${id}-error` : undefined}
          placeholder={t(`machineField.${kind}.ph`)}
          value={row[lang]}
          maxLength={kind === 'type' ? 40 : 120}
          disabled={saving}
          autoComplete="off"
          onChange={(e) => change(row, lang, e.target.value)}
        />
        {errors[key] && (
          <div className="form-field__error" id={`${id}-error`}>
            <AlertIcon width={15} height={15} />
            <span>{errors[key]}</span>
          </div>
        )}
      </div>
    )
  }

  // Drawn on top of the page (not inside the side panel) so it centres on the screen
  return createPortal(
    <div
      className="confirm-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="machine-type-title"
      aria-describedby={onAdd ? 'machine-type-note' : undefined}
      onKeyDown={onKeyDown}
    >
      <div className={`confirm-dialog__box type-dialog type-dialog--single${rows.length > 1 ? ' type-dialog--many' : ''}`} ref={boxRef}>
        <div className="type-dialog__head">
          <span className="type-dialog__icon" aria-hidden="true">
            <TagIcon width={20} height={20} />
          </span>
          <div>
            <h3 id="machine-type-title">{t(onAdd ? 'machineOption.add' : 'machineOption.manage', { field: fieldName })}</h3>
            {onAdd && <p id="machine-type-note">{t('machineOption.note')}</p>}
          </div>
        </div>

        <section className="type-dialog__existing" aria-labelledby="machine-option-existing" aria-busy={loading}>
          <h4 id="machine-option-existing">{t('machineOption.existing', { count: options.length })}</h4>
          {onDelete && <p className="type-dialog__delete-note">{t('machineOption.deleteNote')}</p>}
          {loading ? <p role="status">{t('machineOption.loading')}</p>
            : loadError ? <div role="alert">{t('machineOption.loadError')} <button type="button" className="btn" onClick={onRetry} disabled={saving}>{t('customer.retry')}</button></div>
              : options.length ? <ul className="type-dialog__option-list">
                {options.map((name) => {
                  const label = kind === 'type' ? machineTypeLabel(name) : name
                  return <li key={name}><span>{label}</span>{onDelete && <button type="button" className="type-dialog__remove"
                    aria-label={t('machineOption.deleteLabel', { name: label })} data-tooltip={t('row.delete')}
                    disabled={saving} onClick={() => removeOption(name)}><TrashIcon width={17} height={17} /></button>}</li>
                })}
              </ul> : <p>{t('machineOption.empty')}</p>}
        </section>
        {onAdd && <>
          <h4 className="type-dialog__new-title">{t('machineOption.newNames')}</h4>
          <div className="type-dialog__cols" aria-hidden="true">
            <span>{fieldName}</span>
          </div>
          <div className="type-dialog__rows">
            {rows.map((row, i) => (
              <div key={row.id} className="type-dialog__row">
                {input(row, i, 'en')}
                {rows.length > 1 && (
                  <button
                    type="button"
                    className="type-dialog__remove"
                    disabled={saving}
                    aria-label={t('machineType.removeRow', { n: i + 1 })}
                    data-tooltip={t('machineType.removeRow', { n: i + 1 })}
                    onClick={() => removeRow(i)}
                  >
                    <CloseIcon width={16} height={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </>}

        {saveError && <p role="alert">{saveError}</p>}
        <p className="visually-hidden" role="status">{notice}</p>
        {onAdd && <button type="button" className="type-dialog__add" onClick={addRow} disabled={saving || rows.length >= MAX_ROWS}>
          <PlusIcon width={17} height={17} />
          {t('machineOption.addRow')}
        </button>}

        <div className="form-actions">
          <button type="button" className="btn" onClick={onCancel} disabled={saving}>
            {t('form.cancel')}
          </button>
          {onAdd && <button type="button" className="btn btn--primary" onClick={submit} disabled={saving || loading || loadError}>
            <CheckIcon width={18} height={18} />
            {saving ? t('machine.saving') : count > 1 ? t('machineOption.saveMany', { count }) : t('machineType.save')}
          </button>}
        </div>
      </div>
    </div>,
    document.body,
  )
}
