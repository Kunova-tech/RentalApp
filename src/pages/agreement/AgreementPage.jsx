import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useNavigate } from 'react-router'
import Toast from '../../components/Toast'
import { CheckIcon, ChevronLeftIcon, PencilIcon, PrinterIcon, SlidersIcon } from '../../components/icons'
import {
  DEMO_RETURN_VALUES,
  DEMO_VALUES,
  defaultTitle,
  findMachine,
  toNumber,
  useAgreementHeader,
  useAgreementTemplate,
} from './agreementTemplate'
import { DEMO_MACHINES } from '../../demodata/demoMachines'
import { useLanguage } from '../../contexts/LanguageContext'
import '../../styles/AgreementPage.css'
import AgreementPaper from './AgreementPaper'
import { agreementApi } from '../../api/agreementApi'

function numberRequestId(pageKey, scope, kind) {
  const key = `rentalapp.agreementNumber.${pageKey}.${scope}.${kind}`
  try {
    const saved = sessionStorage.getItem(key)
    if (saved) return saved
    const id = crypto.randomUUID()
    sessionStorage.setItem(key, id)
    return id
  } catch { return crypto.randomUUID() }
}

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
  id: crypto.randomUUID(),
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
function AgreementDocument({ kind, active, onSwitch, onBack, draft, savedAgreement, scope = 'agr' }) {
  const { t } = useLanguage()
  const location = useLocation()
  const [requestId] = useState(() => savedAgreement?.id ?? numberRequestId(location.key, scope, kind))
  const [numberError, setNumberError] = useState(false)
  const [hasEditedNumber, setHasEditedNumber] = useState(Boolean(savedAgreement))
  const numberEdited = useRef(Boolean(savedAgreement))
  const numberResolved = useRef(false)
  const [numberRetry, setNumberRetry] = useState(0)
  const [editableTemplate, setDefaultTemplate] = useAgreementTemplate(kind)
  const [editableHeader, setDefaultHeader] = useAgreementHeader(kind)
  const [documentTemplate, setDocumentTemplate] = useState(() => savedAgreement?.snapshot.template)
  const [documentHeader, setDocumentHeader] = useState(() => savedAgreement?.snapshot.header)
  const template = savedAgreement ? documentTemplate : editableTemplate
  const header = savedAgreement ? documentHeader : editableHeader
  // Editing a saved document changes its snapshot, preserving the defaults for new documents.
  const setTemplate = useCallback((update) => {
    if (savedAgreement) setDocumentTemplate(update)
    else setDefaultTemplate(update)
  }, [savedAgreement, setDefaultTemplate])
  const setHeader = useCallback((key, value) => {
    if (savedAgreement) setDocumentHeader((current) => ({ ...current, [key]: value }))
    else setDefaultHeader(key, value)
  }, [savedAgreement, setDefaultHeader])
  const [values, setValues] = useState(() => savedAgreement?.snapshot.values ?? ({ ...(draft ? draft.values : kind === 'return' ? DEMO_RETURN_VALUES : DEMO_VALUES), no: '' }))
  const [machines, setMachines] = useState(() => savedAgreement?.snapshot.machines ?? draft?.machines ?? DEMO_MACHINES)
  const [loading, setLoading] = useState(!savedAgreement)
  const [ready, setReady] = useState(Boolean(savedAgreement))
  const loaded = useRef(Boolean(savedAgreement))
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(!savedAgreement)
  const [equipmentLocked, setEquipmentLocked] = useState(Boolean(savedAgreement))
  const editSnapshot = useRef(null)
  const [saveError, setSaveError] = useState('')
  const [items, setItems] = useState(() => savedAgreement?.snapshot.items ?? (draft ? draft.items.map((item) => ({ ...item })) : [
    newItem('TES-FD-200-001', { rate: '800.00' }),
    newItem('TES-G45-001', { rate: '650.00' }),
  ]))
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
  useEffect(() => {
    if (!active || savedAgreement) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setNumberError(false)
      try {
        if (!loaded.current) {
          const saved = await agreementApi.get(requestId, controller.signal)
          if (controller.signal.aborted) return
          if (saved) {
            setEquipmentLocked(true)
            setEditing(false)
            const snapshot = saved.snapshot
            setValues(snapshot.values)
            setItems(snapshot.items)
            setMachines(snapshot.machines)
            setTemplate(snapshot.template)
            Object.entries(snapshot.header).forEach(([key, value]) => setHeader(key, value))
            numberEdited.current = true
            setHasEditedNumber(true)
            numberResolved.current = true
          }
          loaded.current = true
          setReady(true)
        }
        if (!numberResolved.current) {
          // Previewing a document must never consume a number.
          const number = await agreementApi.nextNumber(controller.signal)
          if (controller.signal.aborted) return
          if (!numberEdited.current) setValues((current) => ({ ...current, no: number }))
          numberResolved.current = true
        }
      } catch {
        if (!controller.signal.aborted) setNumberError(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [active, requestId, kind, numberRetry, setTemplate, setHeader, savedAgreement])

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

  const changeValue = (id, value) => {
    if (id === 'no') {
      numberEdited.current = true
      setHasEditedNumber(true)
    }
    setValues((v) => ({ ...v, [id]: value }))
  }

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
  const changeItem = (id, key, value) => {
    if (equipmentLocked && (key === 'unit' || key === 'title')) return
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
  }

  const addItem = () => {
    if (equipmentLocked) return
    const item = newItem()
    setItems((list) => [...list, item])
    focusNext.current = `unit-${item.id}`
  }

  const removeItem = (id) => {
    if (equipmentLocked) return
    const index = items.findIndex((it) => it.id === id)
    const neighbour = items[index + 1] ?? items[index - 1]
    setItems((list) => list.filter((it) => it.id !== id))
    if (neighbour) focusNext.current = `unit-${neighbour.id}`
  }

  const save = async () => {
    if (!editing || savingRef.current || !loaded.current) return
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    setToast('')
    const described = items.map((it) => {
      const m = findMachine(it.unit, machines)
      return m && !it.title ? { ...it, title: defaultTitle(m) } : it
    })
    try {
      const rental = described.reduce((sum, item) => sum + toNumber(item.rate) * toNumber(item.qty), 0)
      const saved = await agreementApi.save(requestId, kind, {
        version: 1, values: { ...values, no: values.no.trim() }, items: described,
        header, template, machines,
        totals: { rental, total: rental + toNumber(values.mobDemob) + toNumber(values.deposit) + toNumber(values.sst) },
      }, !numberEdited.current)
      setValues((current) => ({ ...current, no: saved.number }))
      setItems(described)
      setUndo(null)
      setCustomizing(false)
      setAdding(null)
      setEquipmentLocked(true)
      setEditing(false)
      editSnapshot.current = null
      setToast(t('agreement.saved', { no: saved.number }))
    } catch (error) {
      setSaveError(error.message || t('agreement.saveError'))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  // The page gets ready for printing in the "beforeprint" step above
  const print = () => window.print()

  const toggleCustomize = () => {
    setCustomizing((c) => !c)
    setAdding(null)
  }

  const startEditing = () => {
    editSnapshot.current = structuredClone({
      values, items, machines, header, template,
      hasEditedNumber, numberEdited: numberEdited.current,
    })
    setSaveError('')
    setToast('')
    setEditing(true)
  }

  const back = () => {
    if (savingRef.current) return
    if (!editing || !editSnapshot.current) {
      onBack()
      return
    }
    const snapshot = editSnapshot.current
    setValues(snapshot.values)
    setItems(snapshot.items)
    setMachines(snapshot.machines)
    setTemplate(snapshot.template)
    Object.entries(snapshot.header).forEach(([key, value]) => setHeader(key, value))
    setHasEditedNumber(snapshot.hasEditedNumber)
    numberEdited.current = snapshot.numberEdited
    setCustomizing(false)
    setAdding(null)
    setUndo(null)
    setDrag({ section: null, moving: null, over: null })
    focusNext.current = ''
    setSaveError('')
    setToast('')
    setEditing(false)
    editSnapshot.current = null
  }

  return (
    <>
      <section
        id={`${scope}-panel-${kind}`}
        className="agr-card"
        role={savedAgreement ? 'region' : 'tabpanel'}
        aria-label={savedAgreement ? `${t(`agreement.tab.${kind}`)} ${values.no}` : undefined}
        aria-labelledby={savedAgreement ? undefined : `${scope}-tab-${kind}-${kind}`}
        hidden={!active}
      >
        <div className="agr-toolbar">
          {savedAgreement ? <strong>{t(`agreement.tab.${kind}`)} {values.no}</strong> : <AgreementTabs kind={kind} onSwitch={onSwitch} scope={scope} />}
          {customizing && (
            <p className="agr-toolbar__hint" role="status">
              <SlidersIcon width={16} height={16} />
              {t('agreement.customizeHint')}
            </p>
          )}
          <span className="agr-toolbar__spacer" />
          <button type="button" className="btn" onClick={back} disabled={saving}>
            <ChevronLeftIcon width={18} height={18} />
            <span className="btn__label">{t('agreement.back')}</span>
          </button>
          {editing && <button
            type="button"
            className={`btn${customizing ? ' btn--on' : ''}`}
            aria-pressed={customizing}
            onClick={toggleCustomize}
            disabled={loading || saving || !ready}
          >
            {customizing ? <CheckIcon width={18} height={18} /> : <SlidersIcon width={18} height={18} />}
            <span className="btn__label">{customizing ? t('agreement.done') : t('agreement.customize')}</span>
          </button>}
          <button type="button" className="btn" onClick={print} disabled={loading || !ready || !values.no.trim() || (numberError && !hasEditedNumber)}>
            <PrinterIcon width={18} height={18} />
            <span className="btn__label">{t('agreement.print')}</span>
          </button>
          {editing ? <button type="button" className="btn btn--primary" onClick={save} disabled={loading || saving || !ready || !values.no.trim() || (numberError && !hasEditedNumber)}>
            <CheckIcon width={18} height={18} />
            <span className="btn__label">{t(saving ? 'customer.saving' : 'agreement.save')}</span>
          </button> : <button type="button" className="btn btn--primary" disabled={loading || saving || !ready}
            onClick={startEditing}>
            <PencilIcon width={18} height={18} />
            <span className="btn__label">{t('row.edit')}</span>
          </button>}
        </div>

        {numberError && (!ready || !hasEditedNumber) && <div className="form-summary" role="alert">{t(ready ? 'agreement.numberError' : 'agreement.loadError')} <button type="button" className="btn" onClick={() => setNumberRetry((count) => count + 1)}>{t('customer.retry')}</button></div>}
        {saveError && <div className="form-summary" role="alert">{saveError}</div>}
        <div className="agr-scroll">
          <fieldset disabled={!editing || loading || saving || !ready} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <AgreementPaper
            scope={scope}
            readOnly={!editing}
            equipmentLocked={equipmentLocked}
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
          </fieldset>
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
function NewAgreementPage() {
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

function SavedAgreementPage({ id }) {
  const { state } = useLocation()
  const navigate = useNavigate()
  const { t } = useLanguage()
  const [agreement, setAgreement] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const onBack = () => navigate('/process', { state: { viewingProcessId: state?.fromProcessId } })
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      agreementApi.get(id, controller.signal)
        .then((row) => {
          if (controller.signal.aborted) return
          if (row) setAgreement(row)
          else setError(t('agreement.notFound'))
        })
        .catch(() => { if (!controller.signal.aborted) setError(t('agreement.loadError')) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [id, retry, t])
  if (!agreement) return <section className="agr-card">
    <div className="agr-toolbar"><button type="button" className="btn" onClick={onBack}>{t('agreement.back')}</button></div>
    {error ? <div className="form-summary" role="alert">{error} <button type="button" className="btn" onClick={() => { setError(''); setRetry((n) => n + 1) }}>{t('customer.retry')}</button></div> : <p role="status">{t('process.loading')}</p>}
  </section>
  return <AgreementDocument key={agreement.id} kind={agreement.kind} active savedAgreement={agreement} onBack={onBack} />
}

export default function AgreementPage() {
  const { search } = useLocation()
  const id = new URLSearchParams(search).get('id')
  return id ? <SavedAgreementPage key={id} id={id} /> : <NewAgreementPage />
}
