import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useNavigate } from 'react-router'
import Toast from '../../components/Toast'
import { CheckIcon, ChevronLeftIcon, PrinterIcon, SlidersIcon } from '../../components/icons'
import {
  DEMO_RETURN_VALUES,
  DEMO_VALUES,
  defaultTitle,
  findMachine,
  useAgreementHeader,
  useAgreementTemplate,
} from './agreementTemplate'
import { useLanguage } from '../../contexts/LanguageContext'
import '../../styles/AgreementPage.css'
import AgreementPaper from './AgreementPaper'

let nextItemId = 1

// Height the paper fills per printed page: a little under A4's printable 277 mm
// (297 mm minus margins), the same in every browser so the closing part reaches
// the bottom of the sheet. In Safari, "Print headers and footers" should stay off:
// its date / page number lines take room and would push the last part onto a new page.
const PAGE_MM = 262
const PX_PER_MM = 96 / 25.4
// An agreement only a little too tall for one page is printed slightly smaller
// (down to this size) instead of starting a nearly empty second page
const MIN_PRINT_SCALE = 0.85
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

const KINDS = ['rental', 'return']

// "Rental Agreement | Return Agreement" switch at the top left of the toolbar.
// Arrow keys move between the two, like other tab lists.
function AgreementTabs({ kind, onSwitch, scope = 'agr' }) {
  const { t } = useLanguage()
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    onSwitch(KINDS[(KINDS.indexOf(kind) + 1) % KINDS.length])
  }
  return (
    <div className="agr-tabs" role="tablist" aria-label={t('nav.agreement')} onKeyDown={onKeyDown}>
      {KINDS.map((k) => (
        <button
          key={k}
          id={`${scope}-tab-${kind}-${k}`}
          type="button"
          role="tab"
          className="agr-tabs__tab"
          aria-selected={k === kind}
          aria-controls={`${scope}-panel-${k}`}
          tabIndex={k === kind ? 0 : -1}
          onClick={() => k !== kind && onSwitch(k)}
        >
          {t(`agreement.tab.${k}`)}
        </button>
      ))}
    </div>
  )
}

// One contract (rental or return), filled in directly on a page that looks like the print.
// Both have the same layout; each keeps its own values, field layout, title and terms,
// while the company heading is shared. "Customize Fields" lets the user add, delete and
// move fields; that layout is remembered for new agreements. Typing a Unit No in an item
// fills in the machine's model, serial no and full replacement value.
// Design only: Save shows a message; nothing is stored on a server yet.
function AgreementDocument({ kind, active, onSwitch, onBack, draft, scope = 'agr' }) {
  const { t } = useLanguage()
  const [template, setTemplate] = useAgreementTemplate(kind)
  const [header, setHeader] = useAgreementHeader(kind)
  const [values, setValues] = useState(() => draft ? { ...draft.values } : kind === 'return' ? DEMO_RETURN_VALUES : DEMO_VALUES)
  const machines = draft?.machines
  const [items, setItems] = useState(() => draft ? draft.items.map((item) => ({ ...item })) : [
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
  // While printing: null = not printing, 'measure' = one flow being measured,
  // then a list of pages, each the item lines (indexes) printed on it
  const [printPlan, setPrintPlan] = useState(null)

  // When printing starts (Print button or the browser's own print), the paper switches
  // to its A4 layout and is measured, then split into A4 sheets. Every sheet starts
  // with the company heading; the item lines fill the sheets in order, and the
  // closing part (charges, terms, signatures) sits at the bottom of the last sheet.
  // The pages are worked out here rather than left to the browser, because Safari
  // does not repeat a heading on each printed page by itself.
  // If it is only a little too tall for one page, it is shrunk to fit that one page.
  // Only the contract on screen (the active tab) gets ready and prints.
  useEffect(() => {
    if (!active) return
    const before = () => {
      const paper = paperRef.current
      if (!paper) return
      paper.style.removeProperty('--agr-scale') // measure at full size
      flushSync(() => {
        setCustomizing(false)
        setAdding(null)
        setPrintPlan('measure')
      })
      const box = (selector) => paper.querySelector(selector).getBoundingClientRect()
      const mm = (px) => px / PX_PER_MM
      const head = box('.agr-head')
      const thead = box('.agr-items thead')
      const rules = box('.agr-rules')
      const rows = [...paper.querySelectorAll('.agr-items tbody tr:not(.agr-items__add)')].map((tr) =>
        mm(tr.getBoundingClientRect().height),
      )
      const all = rows.map((_, i) => i)
      const totalMm = mm(paper.getBoundingClientRect().height)
      const fit = (PAGE_MM - 1) / totalMm

      let scale = 1
      let plan = [all]
      if (totalMm > PAGE_MM && fit >= MIN_PRINT_SCALE) {
        scale = Math.floor(fit * 100) / 100
      } else if (totalMm > PAGE_MM) {
        // Room each sheet has for item lines: the first sheet also holds the
        // cards; later sheets only the heading and the table's column titles.
        // The closing part must fit under the lines on the last sheet.
        const sheet = PAGE_MM - 2
        const headGap = mm(box('.agr-cards').top - head.top) // heading and the room under it
        const firstRoom = sheet - mm(thead.bottom - head.top)
        const laterRoom = sheet - headGap - mm(thead.height)
        const footMm = mm(paper.getBoundingClientRect().bottom - rules.bottom)
        plan = []
        let page = []
        let room = firstRoom
        rows.forEach((h, i) => {
          if (h > room && page.length > 0) {
            plan.push(page)
            page = []
            room = laterRoom
          }
          page.push(i)
          room -= h
        })
        if (room < footMm) {
          plan.push(page)
          page = []
        }
        plan.push(page)
      }
      flushSync(() => setPrintPlan(plan))
      paper.style.setProperty('--agr-page-height', `${PAGE_MM}mm`)
      paper.style.setProperty('--agr-scale', String(scale))
    }
    const after = () => {
      paperRef.current?.style.removeProperty('--agr-scale')
      setPrintPlan(null)
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [active])

  const hideToast = useCallback(() => {
    setToast('')
    setUndo(null)
  }, [])

  // Keep the focus on a sensible control after moving, adding or deleting
  useEffect(() => {
    if (!focusNext.current) return
    const target = paperRef.current?.querySelector(`[data-focus="${focusNext.current}"]`)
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
        if (key === 'unit' && findMachine(value, machines)?.unitNo !== findMachine(it.unit, machines)?.unitNo) {
          return { ...it, unit: value, title: '', process: undefined }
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
      const m = findMachine(it.unit, machines)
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
      <section
        id={`${scope}-panel-${kind}`}
        className="agr-card"
        role="tabpanel"
        aria-labelledby={`${scope}-tab-${kind}-${kind}`}
        hidden={!active}
      >
        <div className="agr-toolbar">
          <AgreementTabs kind={kind} onSwitch={onSwitch} scope={scope} />
          {customizing && (
            <p className="agr-toolbar__hint" role="status">
              <SlidersIcon width={16} height={16} />
              {t('agreement.customizeHint')}
            </p>
          )}
          <span className="agr-toolbar__spacer" />
          <button type="button" className="btn" onClick={onBack}>
            <ChevronLeftIcon width={18} height={18} />
            <span className="btn__label">{t('agreement.back')}</span>
          </button>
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
            scope={scope}
            machines={machines}
            kind={kind}
            paperRef={paperRef}
            printPlan={printPlan}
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
        message={active ? toast : ''}
        onDone={hideToast}
        action={undo ? { label: t('toast.undo'), onClick: undoRemove } : undefined}
      />
    </>
  )
}

// The Agreement page: a switch between the Rental Agreement and the Return Agreement.
// Both stay open underneath, so what was typed in one is still there after switching.
export default function AgreementPage() {
  const { state } = useLocation()
  const navigate = useNavigate()
  const { t } = useLanguage()
  const drafts = state?.processAgreementDrafts
  const goBack = () => navigate('/process', { state: drafts?.length ? {
    showToday: true, selectedProcessIds: drafts.flatMap((draft) => draft.items.map((item) => item.id)),
  } : null })
  const [currentDraft, setCurrentDraft] = useState(0)
  const [tab, setTab] = useState('rental')
  const switched = useRef(false)

  // After switching, the focus moves to the chosen tab in the contract now on screen
  useEffect(() => {
    if (!switched.current) return
    document.getElementById(`${drafts ? `agr-batch-${currentDraft}` : 'agr'}-tab-${tab}-${tab}`)?.focus()
  }, [tab, currentDraft, drafts])

  const onSwitch = (kind) => {
    switched.current = true
    setTab(kind)
  }

  if (drafts?.length) return <>
    <div className="agr-batch-picker">
      <label htmlFor="agreement-batch">{t('agreement.fromProcesses', { count: drafts.length })}</label>
      <select id="agreement-batch" value={currentDraft} onChange={(event) => setCurrentDraft(Number(event.target.value))}>
        {drafts.map((draft, index) => <option key={draft.id} value={index}>{index + 1}. {draft.label || t('nav.agreement')}</option>)}
      </select>
    </div>
    {drafts.flatMap((draft, index) => KINDS.map((kind) => <AgreementDocument
      key={`${draft.id}-${kind}`} scope={`agr-batch-${index}`} draft={draft} kind={kind}
      active={currentDraft === index && tab === kind} onSwitch={onSwitch} onBack={goBack} />))}
  </>
  return KINDS.map((kind) => <AgreementDocument key={kind} kind={kind} active={tab === kind} onSwitch={onSwitch} onBack={goBack} />)
}
