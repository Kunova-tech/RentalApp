import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertIcon, CheckIcon, CloseIcon, PlusIcon, TagIcon } from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'

const MAX_ROWS = 10
let nextRowId = 1
const newRow = () => ({ id: nextRowId++, en: '', zh: '' })

// Small dialog opened by the "+" next to Type, to add one or more machine types at
// once. Each row is an English and a Chinese name side by side (each shown in that
// language's screens); "Add type" under the rows adds another row. Empty rows are
// skipped; a half-filled row, or a name already in the list or typed twice, is
// pointed out. The page behind dims like the app's confirm dialog. Enter saves,
// Escape or Cancel closes, and focus stays inside.
export default function AddMachineType({ existingNames, onAdd, onCancel }) {
  const { t } = useLanguage()
  const [rows, setRows] = useState(() => [newRow()])
  const [errors, setErrors] = useState({}) // "<row id>-en" / "<row id>-zh" → message
  const boxRef = useRef(null)
  const focusNext = useRef('')

  const inputId = (row, lang) => `machine-type-${row.id}-${lang}`

  // Focus the first box on open, and a row's English box after adding / removing rows
  useEffect(() => {
    const id = focusNext.current || inputId(rows[0], 'en')
    focusNext.current = ''
    document.getElementById(id)?.focus()
  }, [rows.length]) // eslint-disable-line react-hooks/exhaustive-deps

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

  const submit = () => {
    const found = {}
    const seen = new Set()
    const filled = rows.filter((r) => r.en.trim() || r.zh.trim())
    const check = filled.length ? filled : rows.slice(0, 1)
    for (const row of check) {
      for (const lang of ['en', 'zh']) {
        const v = row[lang].trim()
        const key = `${row.id}-${lang}`
        if (!v) found[key] = t(lang === 'en' ? 'machineType.errorEn' : 'machineType.errorZh')
        else if (existingNames.has(v.toLowerCase())) found[key] = t('machineType.taken')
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
    onAdd(filled.map((r) => ({ en: r.en.trim(), zh: r.zh.trim() })))
  }

  const onKeyDown = (e) => {
    // Keys stop here so the side panel behind doesn't react (e.g. close on Escape)
    e.stopPropagation()
    if (e.key === 'Escape') onCancel()
    else if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault()
      submit()
    } else if (e.key === 'Tab') {
      // Keep focus inside the dialog
      const items = [...boxRef.current.querySelectorAll('input, button:not(:disabled)')]
      const i = items.indexOf(document.activeElement)
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length
      e.preventDefault()
      items[next]?.focus()
    }
  }

  const count = rows.filter((r) => r.en.trim() || r.zh.trim()).length

  const input = (row, index, lang) => {
    const key = `${row.id}-${lang}`
    const id = inputId(row, lang)
    const label = t(lang === 'en' ? 'machineType.nameEn' : 'machineType.nameZh')
    return (
      <div className={`form-field type-dialog__cell${errors[key] ? ' form-field--invalid' : ''}`}>
        <input
          id={id}
          aria-label={rows.length > 1 ? t('machineType.rowLabel', { name: label, n: index + 1 }) : label}
          aria-invalid={errors[key] ? 'true' : undefined}
          aria-describedby={errors[key] ? `${id}-error` : undefined}
          placeholder={t(lang === 'en' ? 'machineType.nameEn.ph' : 'machineType.nameZh.ph')}
          value={row[lang]}
          maxLength={40}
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
      aria-describedby="machine-type-note"
      onKeyDown={onKeyDown}
    >
      <div className={`confirm-dialog__box type-dialog${rows.length > 1 ? ' type-dialog--many' : ''}`} ref={boxRef}>
        <div className="type-dialog__head">
          <span className="type-dialog__icon" aria-hidden="true">
            <TagIcon width={20} height={20} />
          </span>
          <div>
            <h3 id="machine-type-title">{t('machineType.new')}</h3>
            <p id="machine-type-note">{t('machineType.note')}</p>
          </div>
        </div>

        <div className="type-dialog__cols" aria-hidden="true">
          <span>{t('machineType.nameEn')}</span>
          <span>{t('machineType.nameZh')}</span>
        </div>
        <div className="type-dialog__rows">
          {rows.map((row, i) => (
            <div key={row.id} className="type-dialog__row">
              {input(row, i, 'en')}
              {input(row, i, 'zh')}
              {rows.length > 1 && (
                <button
                  type="button"
                  className="type-dialog__remove"
                  aria-label={t('machineType.removeRow', { n: i + 1 })}
                  title={t('machineType.removeRow', { n: i + 1 })}
                  onClick={() => removeRow(i)}
                >
                  <CloseIcon width={16} height={16} />
                </button>
              )}
            </div>
          ))}
        </div>

        <button type="button" className="type-dialog__add" onClick={addRow} disabled={rows.length >= MAX_ROWS}>
          <PlusIcon width={17} height={17} />
          {t('machineType.addRow')}
        </button>

        <div className="form-actions">
          <button type="button" className="btn" onClick={onCancel}>
            {t('form.cancel')}
          </button>
          <button type="button" className="btn btn--primary" onClick={submit}>
            <CheckIcon width={18} height={18} />
            {count > 1 ? t('machineType.saveMany', { count }) : t('machineType.save')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
