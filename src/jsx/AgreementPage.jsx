import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Toast from '../components/Toast'
import { CheckIcon, PrinterIcon, SlidersIcon } from '../components/icons'
import {
  DEMO_VALUES,
  defaultTitle,
  findMachine,
  useAgreementHeader,
  useAgreementTemplate,
} from '../js/agreementTemplate'
import { useLanguage } from '../js/context'
import '../css/AgreementPage.css'
import AgreementPaper from './AgreementPaper'

let nextItemId = 1

// Height the paper fills per printed page: a little under A4's printable 277 mm
// (297 mm minus margins). Safari keeps less room when it prints its date / page
// number lines, so it gets a lower height; otherwise its last part spills over.
const IS_SAFARI =
  typeof navigator !== 'undefined' && /^((?!chrome|chromium|android|crios|fxios).)*safari/i.test(navigator.userAgent)
const PAGE_MM = IS_SAFARI ? 232 : 262
const PX_PER_MM = 96 / 25.4
// One machine line: Unit No (fills in the machine), description, rate per day/week/month and quantity
const newItem = (unit = '', extra = {}) => ({
  id: nextItemId++,
  unit,
  title: '',
  rate: '',
  per: 'month',
  qty: '1',
  ...extra,
})

// A new rental agreement, filled in directly on a page that looks like the print.
// "Customize Fields" lets the user add, delete and move fields; that layout is
// remembered and used for every new agreement. Typing a Unit No in an item
// fills in the machine's model, serial no and full replacement value.
// Design only: Save shows a message; nothing is stored on a server yet.
export default function AgreementPage() {
  const { t } = useLanguage()
  const [template, setTemplate] = useAgreementTemplate()
  const [header, setHeader] = useAgreementHeader()
  const [values, setValues] = useState(DEMO_VALUES)
  const [items, setItems] = useState(() => [
    newItem('TES-FD-200-001', { rate: '800.00' }),
    newItem('TES-G45-001', { rate: '650.00' }),
  ])
  const [customizing, setCustomizing] = useState(false)
  const [adding, setAdding] = useState(null) // group showing the "Add field" form
  const [drag, setDrag] = useState({ section: null, moving: null, over: null })
  const [toast, setToast] = useState('')
  const [undo, setUndo] = useState(null) // last deleted field, while Undo is offered
  const focusNext = useRef('') // element (data-focus) that gets the focus after the next render
  const paperRef = useRef(null)
  // While printing: how many A4 pages the agreement fills (null = not printing)
  const [printPages, setPrintPages] = useState(null)

  // When printing starts (Print button or the browser's own print), the paper switches
  // to its A4 layout and is measured. It then fills exactly that many pages, so the
  // closing part (charges, terms, signatures) lands at the bottom of the last page.
  useEffect(() => {
    const before = () => {
      flushSync(() => {
        setCustomizing(false)
        setAdding(null)
        setPrintPages(0)
      })
      const heightMm = (paperRef.current?.getBoundingClientRect().height ?? 0) / PX_PER_MM
      flushSync(() => setPrintPages(Math.max(1, Math.ceil(heightMm / PAGE_MM))))
      paperRef.current?.style.setProperty('--agr-page-height', `${PAGE_MM}mm`)
    }
    const after = () => setPrintPages(null)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])

  const hideToast = useCallback(() => {
    setToast('')
    setUndo(null)
  }, [])

  // Keep the focus on a sensible control after moving, adding or deleting
  useEffect(() => {
    if (!focusNext.current) return
    const target = document.querySelector(`[data-focus="${focusNext.current}"]`)
    focusNext.current = ''
    target?.focus()
  })

  const changeValue = (id, value) => setValues((v) => ({ ...v, [id]: value }))

  // ---------- fields (customize mode) ----------
  const updateSection = (sectionId, change) =>
    setTemplate((tpl) => tpl.map((s) => (s.id === sectionId ? { ...s, fields: change(s.fields) } : s)))

  const moveField = (sectionId, fieldId, step) => {
    updateSection(sectionId, (fields) => {
      const i = fields.findIndex((f) => f.id === fieldId)
      const j = i + step
      if (j < 0 || j >= fields.length) return fields
      const next = [...fields]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
    focusNext.current = `${step < 0 ? 'up' : 'down'}-${fieldId}`
  }

  const dropField = (sectionId, beforeId) => {
    const movingId = drag.moving
    setDrag({ section: null, moving: null, over: null })
    if (!movingId || movingId === beforeId) return
    updateSection(sectionId, (fields) => {
      const moving = fields.find((f) => f.id === movingId)
      const rest = fields.filter((f) => f.id !== movingId)
      const at = rest.findIndex((f) => f.id === beforeId)
      rest.splice(at < 0 ? rest.length : at, 0, moving)
      return rest
    })
  }

  const renameField = (sectionId, fieldId, label) =>
    updateSection(sectionId, (fields) => fields.map((f) => (f.id === fieldId ? { ...f, label } : f)))

  // Deleting is easy to undo, so it doesn't ask first
  const removeField = (sectionId, fieldId) => {
    const section = template.find((s) => s.id === sectionId)
    const index = section.fields.findIndex((f) => f.id === fieldId)
    const field = section.fields[index]
    const neighbour = section.fields[index + 1] ?? section.fields[index - 1]
    updateSection(sectionId, (fields) => fields.filter((f) => f.id !== fieldId))
    setUndo({ sectionId, field, index })
    setToast(t('agreement.fieldRemoved', { name: field.label }))
    focusNext.current = neighbour ? `down-${neighbour.id}` : `add-${sectionId}`
  }

  const undoRemove = () => {
    if (!undo) return
    const { sectionId, field, index } = undo
    updateSection(sectionId, (fields) => [...fields.slice(0, index), field, ...fields.slice(index)])
    setUndo(null)
    setToast(t('agreement.fieldRestored', { name: field.label }))
  }

  const addField = (sectionId, label, type) => {
    const field = { id: `custom-${Date.now()}`, label, type }
    updateSection(sectionId, (fields) => [...fields, field])
    setAdding(null)
    setToast(t('agreement.fieldAdded', { name: label }))
    focusNext.current = `add-${sectionId}`
  }

  // ---------- items ----------
  const changeItem = (id, key, value) =>
    setItems((list) =>
      list.map((it) => {
        if (it.id !== id) return it
        // A different machine starts again from its own description
        if (key === 'unit' && findMachine(value)?.unitNo !== findMachine(it.unit)?.unitNo) {
          return { ...it, unit: value, title: '' }
        }
        return { ...it, [key]: value }
      }),
    )

  const addItem = () => {
    const item = newItem()
    setItems((list) => [...list, item])
    focusNext.current = `unit-${item.id}`
  }

  const removeItem = (id) => {
    const index = items.findIndex((it) => it.id === id)
    const neighbour = items[index + 1] ?? items[index - 1]
    setItems((list) => list.filter((it) => it.id !== id))
    if (neighbour) focusNext.current = `unit-${neighbour.id}`
  }

  const save = () => {
    // Design only: the description falls back to the machine's own name
    const described = items.map((it) => {
      const m = findMachine(it.unit)
      return m && !it.title ? { ...it, title: defaultTitle(m) } : it
    })
    setItems(described)
    setUndo(null)
    setToast(t('agreement.saved', { no: values.no || '—' }))
  }

  // The page gets ready for printing in the "beforeprint" step above
  const print = () => window.print()

  const toggleCustomize = () => {
    setCustomizing((c) => !c)
    setAdding(null)
  }

  return (
    <>
      <section className="agr-card" aria-label={t('nav.agreement')}>
        <div className="agr-toolbar">
          {customizing && (
            <p className="agr-toolbar__hint" role="status">
              <SlidersIcon width={16} height={16} />
              {t('agreement.customizeHint')}
            </p>
          )}
          <span className="agr-toolbar__spacer" />
          <button
            type="button"
            className={`btn${customizing ? ' btn--on' : ''}`}
            aria-pressed={customizing}
            onClick={toggleCustomize}
          >
            {customizing ? <CheckIcon width={18} height={18} /> : <SlidersIcon width={18} height={18} />}
            <span className="btn__label">{customizing ? t('agreement.done') : t('agreement.customize')}</span>
          </button>
          <button type="button" className="btn" onClick={print}>
            <PrinterIcon width={18} height={18} />
            <span className="btn__label">{t('agreement.print')}</span>
          </button>
          <button type="button" className="btn btn--primary" onClick={save}>
            <CheckIcon width={18} height={18} />
            <span className="btn__label">{t('agreement.save')}</span>
          </button>
        </div>

        <div className="agr-scroll">
          <AgreementPaper
            paperRef={paperRef}
            printPages={printPages}
            header={header}
            onHeaderChange={setHeader}
            template={template}
            values={values}
            onChange={changeValue}
            items={items}
            onItem={changeItem}
            onAddItem={addItem}
            onRemoveItem={removeItem}
            customizing={customizing}
            adding={adding}
            drag={drag}
            on={{
              move: moveField,
              rename: renameField,
              remove: removeField,
              add: addField,
              openAdd: setAdding,
              closeAdd: () => setAdding(null),
              dragStart: (section, moving) => setDrag({ section, moving, over: null }),
              dragOver: (over) => setDrag((d) => (d.over === over ? d : { ...d, over })),
              drop: dropField,
              dragEnd: () => setDrag({ section: null, moving: null, over: null }),
            }}
          />
        </div>
      </section>

      <Toast
        message={toast}
        onDone={hideToast}
        action={undo ? { label: t('toast.undo'), onClick: undoRemove } : undefined}
      />
    </>
  )
}
