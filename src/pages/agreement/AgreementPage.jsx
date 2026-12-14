import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Navigate, useLocation, useNavigate } from 'react-router'
import Toast from '../../components/Toast'
import Dropdown from '../../components/Dropdown'
import DateInput from '../../components/DateInput'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, PencilIcon, PrinterIcon, SlidersIcon } from '../../components/icons'
import {
  defaultTitle,
  findMachine,
  useAgreementHeader,
  useAgreementTemplate,
} from './agreementTemplate'
import { useLanguage } from '../../contexts/LanguageContext'
import { useAuth } from '../../contexts/AuthContext'
import '../../styles/AgreementPage.css'
import AgreementPaper from './AgreementPaper'
import RentalSourceSummary from './RentalSourceSummary'
import CustomerDetailsPanel from '../customer/CustomerDetailsPanel'
import { agreementApi } from '../../api/agreementApi'
import { agreementReportApi } from '../../api/agreementReportApi'
import { agreementCharges, validAgreementRate } from '../../utils/agreementCharges'
import { customerApi } from '../../api/customerApi'
import { paginateAgreement } from '../../utils/agreementPagination'
import { displayNameOf, placeOf } from '../../utils/customers'
import { formatDate } from '../../utils/dates'
import { machineTypeLabel } from '../../utils/machineOptions'
import { processErrors } from '../../utils/processes'
import { malaysiaDate } from '../../utils/processAgreements'
import { formatRentalDays, rentalAgreementDateError, rentalPeriodCalendar } from '../../utils/rentalPeriod'
import { agreementModule, canAccess, canSaveAgreementDefaults } from '../../utils/permissions'

const numberRequestKey = (pageKey, scope, kind) => `rentalapp.agreementNumber.${pageKey}.${scope}.${kind}`

function numberRequestId(key) {
  try {
    const saved = sessionStorage.getItem(key)
    if (saved) return saved
    const id = crypto.randomUUID()
    sessionStorage.setItem(key, id)
    return id
  } catch { return crypto.randomUUID() }
}

const PAGE_MM = 277
function openEquipmentPicker(picker) {
  picker.focus()
  requestAnimationFrame(() => {
    if (document.activeElement === picker) picker.click()
  })
}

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

const linkedRentalItem = (process, per) => {
  const rate = process.rate ?? process.price
  return newItem(process.machine.unitNo, {
    id: process.id, title: defaultTitle(process.machine), machineId: process.machine.id,
    existingProcess: true, rentalDate: process.rentalDate, endDate: process.endDate ?? '',
    rate: rate == null ? '' : Number(rate).toFixed(2),
    per: process.rate != null ? process.rateUnit || per || 'month' : process.price != null ? 'rental' : per || 'month',
  })
}

const KINDS = ['rental', 'return']

function equipmentLabel(unit, typeLabel) {
  return typeLabel && typeLabel !== unit ? `${unit} · ${typeLabel}` : unit
}

function withHireDates(values, hireFrom, hireTo) {
  if (hireFrom === (values.hireFrom ?? '') && hireTo === (values.hireTo ?? '')) return values
  return { ...values, hireFrom, hireTo, terms: formatRentalDays(hireFrom, hireTo) }
}

// "Rental Agreement | Return Agreement" switch at the top left of the toolbar.
// Arrow keys move between the two, like other tab lists.
function AgreementTabs({ kind, onSwitch, scope = 'agr' }) {
  const { t } = useLanguage()
  const onKeyDown = (e) => {
    if (!onSwitch) return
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
          aria-controls={onSwitch || k === kind ? `${scope}-panel-${k}` : undefined}
          disabled={!onSwitch && k !== kind}
          tabIndex={k === kind ? 0 : -1}
          onClick={() => k !== kind && onSwitch?.(k)}
        >
          {t(`agreement.tab.${k}`)}
        </button>
      ))}
    </div>
  )
}

// One contract (rental or return), filled in directly on a page that looks like the print.
// Both have the same layout; each keeps its own values, field layout, title and terms,
// loaded from the database for each kind. "Customize Fields" lets the user add, delete and
// move fields; that layout is remembered for new agreements. Typing a Unit No in an item
// fills in the machine's model, serial no and full replacement value.
function AgreementDocument({ kind, active, onSwitch, onBack, onNew, draft, savedAgreement, startInEditMode = false, allowEditing = true, archived = false, scope = 'agr' }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const location = useLocation()
  const requestKey = numberRequestKey(location.key, scope, kind)
  const [requestId] = useState(() => savedAgreement?.id ?? numberRequestId(requestKey))
  const [numberError, setNumberError] = useState(false)
  const [hasEditedNumber, setHasEditedNumber] = useState(Boolean(savedAgreement))
  const numberEdited = useRef(Boolean(savedAgreement))
  const numberResolved = useRef(false)
  const [numberRetry, setNumberRetry] = useState(0)
  const [editableTemplate, setDefaultTemplate] = useAgreementTemplate()
  const [editableHeader, setDefaultHeader, replaceDefaultHeader] = useAgreementHeader(kind)
  const [documentTemplate, setDocumentTemplate] = useState(() => savedAgreement?.snapshot.template)
  const [documentHeader, setDocumentHeader] = useState(() => savedAgreement?.snapshot.header)
  const template = savedAgreement ? documentTemplate : editableTemplate
  const header = savedAgreement ? documentHeader : editableHeader
  const replaceHeader = savedAgreement ? setDocumentHeader : replaceDefaultHeader
  // Editing a saved document changes its snapshot, preserving the defaults for new documents.
  const setTemplate = useCallback((update) => {
    if (savedAgreement) setDocumentTemplate(update)
    else setDefaultTemplate(update)
  }, [savedAgreement, setDefaultTemplate])
  const setHeader = useCallback((key, value) => {
    if (savedAgreement) setDocumentHeader((current) => ({ ...current, [key]: value }))
    else setDefaultHeader(key, value)
  }, [savedAgreement, setDefaultHeader])
  const [values, setValues] = useState(() => savedAgreement?.snapshot.values ?? {
    ...draft?.values,
    no: '',
    date: draft?.values?.date || malaysiaDate(),
    terms: formatRentalDays(draft?.values?.hireFrom, draft?.values?.hireTo) || draft?.values?.terms || '',
  })
  const [machines, setMachines] = useState(() => savedAgreement?.snapshot.machines ?? draft?.machines ?? [])
  const [snapshotVersion, setSnapshotVersion] = useState(() => savedAgreement ? savedAgreement.snapshot.version ?? 1 : 2)
  const prorate = snapshotVersion >= 2
  const [loading, setLoading] = useState(!savedAgreement)
  const [ready, setReady] = useState(Boolean(savedAgreement))
  const loaded = useRef(Boolean(savedAgreement))
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)
  const [editingRequested, setEditing] = useState(!savedAgreement || startInEditMode)
  const [equipmentLocked, setEquipmentLocked] = useState(Boolean(savedAgreement))
  const [equipmentEditToken, setEquipmentEditToken] = useState(null)
  const equipmentTokenRef = useRef(null)
  const pageOpen = useRef(false)
  useEffect(() => {
    pageOpen.current = true
    const close = () => {
      pageOpen.current = false
      const token = equipmentTokenRef.current
      equipmentTokenRef.current = null
      if (token) void agreementApi.closeEquipmentEdit(requestId, token).catch(() => {})
    }
    const hide = () => { close(); setEquipmentEditToken(null) }
    const show = () => { pageOpen.current = true }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    return () => {
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
      close()
    }
  }, [requestId])
  const customizeSnapshot = useRef(null)
  const [saveError, setSaveError] = useState('')
  const [items, setItems] = useState(() => {
    const source = savedAgreement?.snapshot.items ?? draft?.items ?? []
    return source.map((item) => ({ ...item,
      machineId: item.machineId ?? item.process?.machineId ?? item.process?.machine?.id,
    }))
  })
  const editSnapshot = useRef(startInEditMode && savedAgreement ? {
    ...savedAgreement.snapshot, items, hasEditedNumber: true, numberEdited: true,
  } : null)
  const canEditCompanies = canAccess(user, 'company', 'edit')
  const canSaveDefaults = canSaveAgreementDefaults(user, kind)
  const canEditDocument = !archived && (equipmentLocked || allowEditing) &&
    canAccess(user, agreementModule(kind), equipmentLocked ? 'edit' : 'create')
  const editing = editingRequested && canEditDocument
  const [selectedCompanyId, setCompanyId] = useState(() => savedAgreement?.snapshot.customerId ?? '')
  const [editingCompany, setEditingCompany] = useState(null)
  const [options, setOptions] = useState(null)
  const companyMatches = !selectedCompanyId && equipmentLocked && kind === 'rental'
    ? options?.companies.filter((company) => displayNameOf(company) === values.customer) : undefined
  const companyId = companyMatches?.length === 1 ? companyMatches[0].id : selectedCompanyId
  const [optionsError, setOptionsError] = useState(false)
  const [optionsRetry, setOptionsRetry] = useState(0)
  const [selectingReturn, setSelectingReturn] = useState(false)
  const [returnRental, setReturnRental] = useState(null)
  const [savedRentalNumbers, setSavedRentalNumbers] = useState(() => savedAgreement?.snapshot.sourceRentalNumbers ?? [])
  const sourceRentalNumbers = savedRentalNumbers.length ? savedRentalNumbers : [returnRental?.summary?.number].filter(Boolean)
  const [confirmedReturnIds, setConfirmedReturnIds] = useState([])
  const [returnSourceOpen, setReturnSourceOpen] = useState(true)
  const directRental = kind === 'rental' && !draft && !savedAgreement
  const directReturn = kind === 'return' && !draft && !savedAgreement
  const processesSaved = directRental && items.some((item) => item.process)
  const canBuildProcesses = editing && ((directRental && !equipmentLocked && !processesSaved) ||
    (kind === 'rental' && equipmentLocked && Boolean(equipmentEditToken)))
  const canSelectReturns = editing && directReturn && (!equipmentLocked || Boolean(equipmentEditToken && returnRental))
  const canPickEquipment = canBuildProcesses || canSelectReturns
  const canSaveAgreement = Boolean(draft || savedAgreement || processesSaved || (directReturn && items.length))
  const canSubmitAgreement = canPickEquipment
    ? Boolean(companyId && items[0]?.machineId && (!directReturn || returnRental)) : canSaveAgreement
  const [addingEquipment, setAddingEquipment] = useState(!savedAgreement?.snapshot.items.length)
  const showEmptyEquipmentRow = canPickEquipment && addingEquipment
  const [customizing, setCustomizing] = useState(false)
  const [adding, setAdding] = useState(null) // group showing the "Add field" form
  const [drag, setDrag] = useState({ section: null, moving: null, over: null })
  const [toast, setToast] = useState('')
  const [undo, setUndo] = useState(null) // last deleted field, while Undo is offered
  const focusNext = useRef('') // element (data-focus) that gets the focus after the next render
  const sectionRef = useRef(null)
  const paperRef = useRef(null)
  const scrollRef = useRef(null)
  const previewRef = useRef(null)
  const [zoom, setZoom] = useState(100)
  const [previewHeight, setPreviewHeight] = useState(0)
  const measureRef = useRef(null)
  const editMeasureRef = useRef(null)
  const [printing, setPrinting] = useState(false)
  const [pagePlans, setPagePlans] = useState(null)
  const canPrint = active && ready && !loading && !saving && !selectingReturn &&
    !customizing && !editing && equipmentLocked && Boolean(values.no.trim())
  useEffect(() => {
    if (!active) return
    const preview = scrollRef.current
    let lastStep = -Infinity
    const onWheel = (event) => {
      if (!event.ctrlKey || !event.deltaY || !event.cancelable) return
      event.preventDefault()
      if (event.timeStamp - lastStep < 80) return
      lastStep = event.timeStamp
      const step = event.deltaY < 0 ? 10 : -10
      setZoom((current) => Math.min(160, Math.max(40, current + step)))
    }
    preview.addEventListener('wheel', onWheel, { passive: false })
    return () => preview.removeEventListener('wheel', onWheel)
  }, [active])
  useLayoutEffect(() => {
    if (!active) return
    const preview = previewRef.current
    const measure = () => setPreviewHeight(preview.offsetHeight)
    const observer = new ResizeObserver(measure)
    measure()
    observer.observe(preview)
    return () => observer.disconnect()
  }, [active])
  useEffect(() => {
    if (!active || !canPickEquipment) return
    const controller = new AbortController()
    const { signal } = controller
    const optionsRequest = kind === 'return' ? agreementApi.returnOptions(signal) : agreementApi.rentalOptions(signal)
    Promise.all([optionsRequest, canEditCompanies ? customerApi.list(signal) : []])
      .then(([{ companies, ...equipmentOptions }, editableCompanies]) => {
        if (controller.signal.aborted) return
        const editableById = new Map(editableCompanies.map((company) => [company.id, company]))
        const availableCompanies = new Map(companies.map((row) => [row.id, editableById.get(row.id) ?? row]))
        for (const process of equipmentOptions.returns ?? []) {
          if (process.customerId && process.customer && !availableCompanies.has(process.customerId)) {
            availableCompanies.set(process.customerId, process.customer)
          }
        }
        setOptions({
          companies: [...availableCompanies.values()],
          editableCompanyIds: new Set(editableById.keys()),
          ...equipmentOptions,
        })
        setOptionsError(false)
      })
      .catch(() => { if (!controller.signal.aborted) setOptionsError(true) })
    return () => controller.abort()
  }, [active, canEditCompanies, canPickEquipment, kind, optionsRetry])

  useEffect(() => {
    if (!active || savedAgreement) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setNumberError(false)
      try {
        if (!loaded.current) {
          const defaults = await agreementApi.defaults(kind, controller.signal)
          if (controller.signal.aborted) return
          if (defaults) {
            setTemplate(defaults.template)
            Object.entries(defaults.header).forEach(([key, value]) => setHeader(key, value))
          }
          const saved = await agreementApi.get(requestId, controller.signal)
          if (controller.signal.aborted) return
          if (saved) {
            setEquipmentLocked(true)
            setEditing(false)
            const snapshot = saved.snapshot
            setSnapshotVersion(snapshot.version ?? 1)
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

  // Measure a separate read-only flow so editing never loses focus during pagination.
  useLayoutEffect(() => {
    if (!active || !ready || customizing) return
    const paper = measureRef.current
    if (!paper) return
    const measure = () => {
      const flows = [paper, editMeasureRef.current].filter(Boolean)
      // Print media hides the measurement flows. Keep the existing plan then.
      if (flows.some((flow) => !flow.getBoundingClientRect().width)) return
      const measurements = flows.map((flow) => {
        const box = (selector) => flow.querySelector(selector).getBoundingClientRect()
        // Derive the scale from a known width, including any inherited CSS zoom.
        const mm = (px) => px * 190 / flow.getBoundingClientRect().width
        const head = box('.agr-head')
        const tableHead = box('.agr-items thead')
        const headGap = mm(box('.agr-cards').top - head.top)
        return {
          rows: [...flow.querySelectorAll('.agr-items tbody tr')].map((row) => mm(row.getBoundingClientRect().height)),
          firstRoom: PAGE_MM - 1 - mm(tableHead.bottom - head.top),
          laterRoom: PAGE_MM - 1 - headGap - mm(tableHead.height) - 3,
          // The filler is display:none while editing, so its rectangle is zero.
          // Measure from the real table instead, including the gap before the footer.
          footerHeight: mm(box('.agr-foot').bottom - box('.agr-items').bottom),
        }
      })
      const rows = measurements[0].rows.map((_, index) => Math.max(...measurements.map((flow) => flow.rows[index])))
      const room = {
        firstRoom: Math.min(...measurements.map((flow) => flow.firstRoom)),
        laterRoom: Math.min(...measurements.map((flow) => flow.laterRoom)),
        footerHeight: Math.max(...measurements.map((flow) => flow.footerHeight)),
      }
      const screen = paginateAgreement({ ...room, rows })
      const print = showEmptyEquipmentRow ? paginateAgreement({ ...room, rows: rows.slice(0, -1) }) : screen
      const next = { screen, print }
      setPagePlans((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(paper)
    if (editMeasureRef.current) observer.observe(editMeasureRef.current)
    return () => observer.disconnect()
  }, [active, ready, customizing, editing, values, items, header, template, machines, showEmptyEquipmentRow])

  useEffect(() => {
    if (!canPrint) return
    const before = () => flushSync(() => {
      setCustomizing(false)
      setAdding(null)
      setPrinting(true)
    })
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [canPrint])

  const hideToast = useCallback(() => {
    setToast('')
    setUndo(null)
  }, [])

  // Keep the focus on a sensible control after moving, adding or deleting
  useEffect(() => {
    const focusKey = focusNext.current
    if (!focusKey) return
    focusNext.current = ''
    const focus = () => {
      const target = paperRef.current?.querySelector(`[data-focus="${focusKey}"]`)
      if (focusKey === 'add-equipment' && target) openEquipmentPicker(target)
      else target?.focus()
    }
    // Equipment rows can move to a different sheet when the pagination plan updates.
    if (focusKey === 'add-equipment' || focusKey.startsWith('unit-')) requestAnimationFrame(focus)
    else focus()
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
    if (!canSaveAgreement && !canPickEquipment) return
    if (key === 'qty') return
    if ((equipmentLocked || draft || canPickEquipment) && (key === 'unit' || key === 'title')) return
    setItems((list) =>
      list.map((it) => {
        if (it.id !== id) return it
        // A different machine starts again from its own description
        if (key === 'unit' && findMachine(value, machines)?.unitNo !== findMachine(it.unit, machines)?.unitNo) {
          return { ...it, unit: value, title: '', process: undefined }
        }
        if (kind === 'return' && (key === 'rate' || key === 'per') && it[key] !== value) {
          return { ...it, [key]: value, rentalAmount: undefined }
        }
        return { ...it, [key]: value }
      }),
    )
  }

  const fillHirer = (company) => {
    setValues((current) => ({
      ...current, customer: displayNameOf(company), hirerRegNo: company.companyNo || '', address: placeOf(company) || '',
    }))
  }

  const selectCompany = (event) => {
    const company = options?.companies.find((row) => row.id === event.target.value)
    if (company) {
      setCompanyId(company.id)
      fillHirer(company)
      setSaveError('')
    }
  }

  const saveCompany = async (details) => {
    const updated = await customerApi.update(editingCompany.id, details)
    setOptions((current) => ({
      ...current,
      companies: current.companies.map((company) => company.id === updated.id ? updated : company),
    }))
    fillHirer(updated)
    setEditingCompany(null)
    setToast(t('editCustomer.saved', { name: displayNameOf(updated) }))
  }

  const updateLinkedDates = (equipment) => {
    if (equipmentLocked) return
    const linked = equipment.filter((item) => item.existingProcess)
    const first = linked[0]
    const start = first && linked.every((item) => item.rentalDate === first.rentalDate) ? first.rentalDate : ''
    const end = first && linked.every((item) => item.endDate === first.endDate) ? first.endDate : ''
    setValues((current) => withHireDates(current, start, end))
  }

  const putEquipment = (next, machine, item) => {
    const index = item ? items.findIndex((row) => row.id === item.id) : items.length
    if (index < 0) return
    setMachines(machines.toSpliced(index, item ? 1 : 0, machine))
    const equipment = items.toSpliced(index, item ? 1 : 0, next)
    setItems(equipment)
    if (next.existingProcess || item?.existingProcess) updateLinkedDates(equipment)
    if (!item) setAddingEquipment(false)
    focusNext.current = `unit-${next.id}`
    setSaveError('')
  }

  const selectMachine = (event, item) => {
    const process = selectableRentals.find(({ id }) => id === event.target.value)
    const machine = process?.machine ?? selectableMachines.find(({ id }) => id === event.target.value)
    if (!machine || machines.some((row) => row.id === machine.id)) return
    const next = process ? linkedRentalItem(process, item?.per) : newItem(machine.unitNo, {
      title: defaultTitle(machine), machineId: machine.id,
      ...(item ? { per: item.per } : {}),
    })
    putEquipment(next, machine, item)
  }

  const selectReturnRental = async (event) => {
    const id = event.target.value
    if (!id || id === returnRental?.id || equipmentLocked || selectingReturn || savingRef.current) return
    setSelectingReturn(true)
    setSaveError('')
    try {
      const rental = await agreementApi.returnRental(id)
      setReturnRental({ ...rental, id })
      setConfirmedReturnIds([])
      setCompanyId(rental.customerId ?? '')
      setValues((current) => ({ ...rental.values, no: current.no, date: malaysiaDate() }))
      setItems(rental.equipment.map(({ item }) => item))
      setMachines(rental.equipment.map(({ machine }) => machine))
      setAddingEquipment(false)
    } catch {
      setSaveError(t('agreement.returnEquipmentError'))
      setOptionsRetry((count) => count + 1)
    } finally {
      setSelectingReturn(false)
    }
  }

  const selectReturnedMachine = (event) => {
    const equipment = selectableReturns.find(({ item }) => item.id === event.target.value)
    if (equipment) putEquipment(equipment.item, equipment.machine)
  }

  const removeMachine = (id) => {
    if (kind === 'rental' && equipmentLocked && items.some((item) => item.id === id && item.process?.returnedAt)) {
      setSaveError(t('agreement.equipmentRemovalBlocked'))
      return
    }
    const remaining = items.filter((item) => item.id !== id)
    setItems(remaining)
    if (items.some((item) => item.id === id && item.existingProcess)) updateLinkedDates(remaining)
    setMachines(machines.filter((_, index) => items[index].id !== id))
    if (!remaining.length) setAddingEquipment(true)
    setSaveError('')
  }

  const openAddMachine = useCallback(() => {
    const picker = paperRef.current?.querySelector('[data-focus="add-equipment"]')
    if (picker) {
      openEquipmentPicker(picker)
      return
    }
    focusNext.current = 'add-equipment'
    setAddingEquipment(true)
  }, [])

  const save = async () => {
    if (!canSubmitAgreement || !editing || selectingReturn || savingRef.current || !loaded.current || !values.no.trim()) return
    const invalidRateIndex = items.findIndex((item) => !validAgreementRate(item.rate))
    if (invalidRateIndex !== -1) {
      setSaveError(t('agreement.rateRequired', { n: invalidRateIndex + 1 }))
      paperRef.current?.querySelector(`[data-rate-index="${invalidRateIndex}"]`)?.focus()
      return
    }
    const documentValues = { ...values, no: values.no.trim() }
    const dateError = rentalAgreementDateError(documentValues, kind === 'return', kind === 'return' ? malaysiaDate() : undefined)
    if (dateError) {
      setSaveError(t(dateError))
      return
    }
    const newEquipment = canBuildProcesses && items.find((item) => !item.existingProcess && !item.process)
    if (newEquipment) {
      const rentalDate = values.hireFrom
      const endDate = values.hireTo || ''
      const errors = processErrors({ machineId: newEquipment.machineId, customerId: companyId, rentalDate, endDate })
      const validationError = Object.values(errors)[0]
      if (validationError) {
        setSaveError(t(validationError))
        return
      }
    }
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    setToast('')
    const described = items.map((it) => {
      const m = findMachine(it.unit, machines)
      const describedItem = m && !it.title ? { ...it, title: defaultTitle(m) } : it
      return canBuildProcesses && equipmentLocked && it.process?.id
        ? { ...describedItem, id: it.process.id, machineId: it.machineId ?? it.process.machineId ?? m?.id }
        : describedItem
    })
    try {
      const { rental, total } = agreementCharges(described, documentValues, prorate, kind)
      const saved = await agreementApi.save(requestId, kind, {
        version: snapshotVersion, values: documentValues, items: described,
        header, template, machines,
        ...(directReturn && returnRental ? { sourceRentalId: returnRental.id } : {}),
        ...(canSelectReturns && companyId ? { customerId: companyId } : {}),
        totals: { rental, total },
      }, !numberEdited.current, false, canBuildProcesses ? companyId : undefined,
      kind === 'return' && (!equipmentLocked || canSelectReturns) ? true : undefined,
      canPickEquipment && equipmentLocked ? equipmentEditToken : undefined)
      if (saved.equipmentEditToken) {
        if (!pageOpen.current) {
          void agreementApi.closeEquipmentEdit(requestId, saved.equipmentEditToken).catch(() => {})
          return
        }
        equipmentTokenRef.current = saved.equipmentEditToken
        setEquipmentEditToken(saved.equipmentEditToken)
      }
      setValues(saved.snapshot?.values ?? { ...documentValues, no: saved.number })
      if (saved.snapshot?.sourceRentalNumbers?.length) setSavedRentalNumbers(saved.snapshot.sourceRentalNumbers)
      setItems(saved.snapshot?.items ?? described)
      if (kind === 'return') setConfirmedReturnIds((saved.snapshot?.items ?? described).map((item) => item.id))
      if (saved.snapshot) {
        if (saved.snapshot.customerId) setCompanyId(saved.snapshot.customerId)
        setSnapshotVersion(saved.snapshot.version ?? 1)
        setMachines(saved.snapshot.machines)
        setTemplate(saved.snapshot.template)
        Object.entries(saved.snapshot.header).forEach(([key, value]) => setHeader(key, value))
      }
      setUndo(null)
      setCustomizing(false)
      setAdding(null)
      setEquipmentLocked(true)
      setAddingEquipment(false)
      setEditing(false)
      editSnapshot.current = null
      setToast(t(canBuildProcesses ? 'agreement.rentalAndProcessesSaved' : 'agreement.saved', { no: saved.number }))
    } catch (error) {
      setSaveError(error.fields?.agreementNumber ? t(error.fields.agreementNumber)
        : error.fields?.hireTo ? t(error.fields.hireTo)
        : error.fields?.equipmentLocked ? t('agreement.equipmentEditingClosed')
        : error.fields?.equipmentRemoval ? t('agreement.equipmentRemovalBlocked')
        : error.fields?.rentalEquipment ? t('agreement.rentalEquipmentError')
        : error.fields?.returnStartsOn ? t('agreement.returnStartsOn', { date: formatDate(error.fields.returnStartsOn) })
        : error.fields?.returnedEquipment ? t('agreement.returnedEquipmentError')
        : error.fields?.machineId ? t('agreement.stockChanged') : error.message || t('agreement.saveError'))
      if (error.fields?.machineId || error.fields?.returnedEquipment || error.fields?.rentalEquipment) setOptionsRetry((count) => count + 1)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  // The page gets ready for printing in the "beforeprint" step above
  const print = () => {
    if (canPrint && !savingRef.current) window.print()
  }

  const toggleCustomize = async () => {
    if (savingRef.current) return
    if (!customizing) customizeSnapshot.current = { header, template }
    if (customizing && canSaveDefaults) {
      savingRef.current = true
      setSaving(true)
      setSaveError('')
      setToast('')
      try {
        await agreementApi.saveDefaults(kind, { header, template })
        setToast(t('agreement.layoutSaved'))
      } catch {
        setSaveError(t('agreement.layoutSaveError'))
        return
      } finally {
        savingRef.current = false
        setSaving(false)
      }
    }
    if (customizing) customizeSnapshot.current = null
    setCustomizing(!customizing)
    setAdding(null)
  }

  const cancelCustomize = () => {
    const snapshot = customizeSnapshot.current
    if (savingRef.current || !snapshot) return
    setTemplate(snapshot.template)
    replaceHeader(snapshot.header)
    customizeSnapshot.current = null
    focusNext.current = ''
    setCustomizing(false)
    setAdding(null)
    setUndo(null)
    setDrag({ section: null, moving: null, over: null })
    setSaveError('')
    setToast('')
  }

  const startEditing = () => {
    editSnapshot.current = structuredClone({
      values, items, machines, header, template,
      hasEditedNumber, numberEdited: numberEdited.current, customerId: selectedCompanyId,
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
    setCompanyId(snapshot.customerId ?? '')
    setAddingEquipment(!snapshot.items.length)
    setMachines(snapshot.machines)
    setTemplate(snapshot.template)
    replaceHeader(snapshot.header)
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

  const selectableMachines = options?.machines?.filter((machine) =>
    !machines.some((row) => row.id === machine.id)) ?? []
  const selectableRentals = options?.rentals?.filter((process) =>
    !machines.some((machine) => machine.id === process.machine.id)
  ) ?? []
  const selectableReturns = returnRental?.equipment.filter(({ item }) =>
    !items.some((current) => current.id === item.id),
  ) ?? []
  const rentalEquipmentOption = ({ id, processNumber, machine }) => ({
    value: id, label: [equipmentLabel(machine.unitNo, machineTypeLabel(machine.type)), processNumber].filter(Boolean).join(' · '),
  })
  const equipmentOptions = directReturn
    ? selectableReturns.map(({ item, machine }) => rentalEquipmentOption({ id: item.id, processNumber: item.process.processNumber, machine }))
    : [
      ...selectableRentals.map(rentalEquipmentOption),
      ...selectableMachines.map((machine) => {
        const label = equipmentLabel(machine.unitNo, machineTypeLabel(machine.type))
        return { value: machine.id, label: `${label} · ${t('agreement.newProcessOption')}`, triggerLabel: label }
      }),
    ]
  const keyboardAddEnabled = active && canPickEquipment && editing && ready && !loading && !saving &&
    !selectingReturn && !customizing && !editingCompany && equipmentOptions.length > 0
  useEffect(() => {
    if (!keyboardAddEnabled) return
    const addOnEnter = (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
      const { target } = event
      if (target !== document.body && target !== document.documentElement && !sectionRef.current?.contains(target)) return
      if (target.closest?.('.fixed-date-input__picker, .agr-hirer-company, .agr-add-equipment')) return
      // Agreement textareas prevent newlines, while open dropdowns consume Enter to choose an option.
      if (event.defaultPrevented && !target.matches?.('textarea.agr-input--wrap')) return
      event.preventDefault()
      if (!event.repeat) openAddMachine()
    }
    document.addEventListener('keydown', addOnEnter)
    return () => document.removeEventListener('keydown', addOnEnter)
  }, [keyboardAddEnabled, openAddMachine])
  const visibleFields = new Set(template.flatMap((section) => section.fields.map((field) => field.id)))
  const { start, end } = rentalPeriodCalendar({
    rentalDate: values.hireFrom || '',
    endDate: values.hireTo ?? '',
    onChange: ({ rentalDate, endDate }) => setValues((current) => withHireDates(current, rentalDate, endDate)),
    t,
  })
  const hireDates = kind === 'return' ? {
    hireFrom: { required: true, onChange: (event) => setValues((current) => withHireDates(current, event.target.value, current.hireTo)) },
    hireTo: { required: true, max: malaysiaDate(),
      onChange: (event) => setValues((current) => withHireDates(current, current.hireFrom, event.target.value)) },
  } : {
    hireFrom: { ...start, required: true, anchorSelector: '.fixed-date-input' },
    hireTo: { ...end, anchorSelector: '.fixed-date-input' },
  }
  const missingProcessDates = [
    !visibleFields.has('hireFrom') && ['hireFrom', 'process.rentalDate'],
    !visibleFields.has('hireTo') && ['hireTo', 'process.endDate'],
  ].filter(Boolean)
  const selectEquipment = directReturn ? selectReturnedMachine : selectMachine
  const equipmentPlaceholder = options && !equipmentOptions.length && (!directReturn || returnRental)
    ? (directReturn ? 'agreement.noReturnedMachines' : 'agreement.noStockMachines') : 'agreement.addMachineShort'
  const selectedCompany = options?.companies.find((row) => row.id === companyId)
  const canEditCompany = canEditCompanies && selectedCompany && options.editableCompanyIds.has(companyId)
  const processControls = canPickEquipment && !customizing ? {
    company: (id) => <div className="agr-hirer-company">
      <Dropdown id={id} compact value={companyId} aria-label={t('process.selectCustomer')}
        disabled={!options || saving || selectingReturn || (directReturn && (!returnRental || !options.companies.length))}
        placeholder={t(directReturn && options && !options.companies.length ? 'agreement.noReturnedMachines' : 'process.selectCustomer')} onChange={selectCompany}
        options={options?.companies.map((row) => ({ value: row.id, label: displayNameOf(row) })) ?? []} />
      <button type="button" className="agr-tool agr-hirer-company__edit"
        aria-label={t('customerView.edit')} data-tooltip={t('customerView.edit')}
        disabled={!canEditCompany || saving || selectingReturn || (directReturn && !returnRental)}
        onClick={() => setEditingCompany(selectedCompany)}>
        <PencilIcon width={14} height={14} />
      </button>
    </div>,
    equipment: <Dropdown compact value="" aria-label={t(directReturn ? 'agreement.addReturnedMachine' : 'agreement.addMachine')}
      disabled={!equipmentOptions.length || saving || selectingReturn}
      data-focus="add-equipment"
      placeholder={t(equipmentPlaceholder)}
      onChange={selectEquipment} options={equipmentOptions} />,
    machinePicker: directReturn ? undefined : (item, label) => {
      const selectedId = item.existingProcess ? item.id : item.machineId
      const selectedLabel = equipmentLabel(item.unit, label)
      return <Dropdown compact value={selectedId} disabled={!options || saving || selectingReturn}
        data-focus={`unit-${item.id}`}
        aria-label={t('agreement.changeMachine', { unit: item.unit })}
        aria-keyshortcuts={keyboardAddEnabled ? 'Enter' : undefined}
        onChange={(event) => selectEquipment(event, item)}
        options={[{ value: selectedId, label: selectedLabel, triggerLabel: label }, ...equipmentOptions]} />
    },
    removeMachine,
    removeEmptyEquipment: () => setAddingEquipment(false),
  } : null

  return (
    <>
      <section
        ref={sectionRef}
        id={`${scope}-panel-${kind}`}
        className={canPrint ? 'agr-card' : 'agr-card agr-card--print-locked'}
        role={equipmentLocked ? 'region' : 'tabpanel'}
        aria-labelledby={equipmentLocked ? `${scope}-title-${kind}` : `${scope}-tab-${kind}-${kind}`}
        hidden={!active}
      >
        <div className="agr-toolbar">
          {equipmentLocked
            ? <strong id={`${scope}-title-${kind}`}>{t(`agreement.tab.${kind}`)} {values.no}</strong>
            : <AgreementTabs kind={kind} onSwitch={onSwitch} scope={scope} />}
          {customizing && (
            <p className="agr-toolbar__hint" role="status">
              <SlidersIcon width={16} height={16} />
              {t(canSaveDefaults ? 'agreement.customizeHint' : 'agreement.customizeDocumentHint')}
            </p>
          )}
          <span className="agr-toolbar__spacer" />
          {onBack && !onSwitch && <button type="button" className="btn" onClick={back} disabled={saving || selectingReturn}>
            <ChevronLeftIcon width={18} height={18} />
            <span className="btn__label">{t('agreement.back')}</span>
          </button>}
          {customizing && <button type="button" className="btn" onClick={cancelCustomize} disabled={saving}>
            <span className="btn__label">{t('form.cancel')}</span>
          </button>}
          {editing && <button
            type="button"
            className={`btn${customizing ? ' btn--on' : ''}`}
            aria-pressed={customizing}
            onClick={toggleCustomize}
            disabled={loading || saving || selectingReturn || !ready}
          >
            {customizing ? <CheckIcon width={18} height={18} /> : <SlidersIcon width={18} height={18} />}
            <span className="btn__label">{t(customizing ? (saving ? 'customer.saving' : 'agreement.saveLayout') : 'agreement.customize')}</span>
          </button>}
          {canPrint && onNew && <button type="button" className="btn" onClick={() => {
            try { sessionStorage.removeItem(requestKey) } catch { /* A fresh form can still generate its own ID. */ }
            onNew()
          }}>{t(kind === 'return' ? 'agreement.newReturn' : 'agreement.newRental')}</button>}
          
          {canPrint && <button type="button" className="btn" onClick={print}>
            <PrinterIcon width={18} height={18} />
            <span className="btn__label">{t('agreement.print')}</span>
          </button>}
          
          {editing ? <button type="button" className="btn btn--primary" onClick={save}
            disabled={!canSubmitAgreement || loading || saving || selectingReturn || !ready || customizing ||
              !values.no.trim() || (numberError && !hasEditedNumber)}>
            <CheckIcon width={18} height={18} />
            <span className="btn__label">{t(saving ? 'customer.saving' : 'agreement.save')}</span>
          </button> : canSaveAgreement && canEditDocument && <button type="button" className="btn btn--primary" disabled={loading || saving || !ready}
            onClick={startEditing}>
            <PencilIcon width={18} height={18} />
            <span className="btn__label">{t('row.edit')}</span>
          </button>}
        </div>

        {numberError && (!ready || !hasEditedNumber) && <div className="form-summary" role="alert">{t(ready ? 'agreement.numberError' : 'agreement.loadError')} <button type="button" className="btn" onClick={() => setNumberRetry((count) => count + 1)}>{t('customer.retry')}</button></div>}
        {saveError && <div className="form-summary" role="alert">{saveError}</div>}
        {canPickEquipment && optionsError && <div className="form-summary" role="alert">{t('process.error.loadOptions')} <button type="button" className="btn" onClick={() => setOptionsRetry((count) => count + 1)}>{t('customer.retry')}</button></div>}
        <div className={`agr-workspace${canSelectReturns ? ' agr-workspace--with-source' : ''}`}>
        {canSelectReturns && <aside className={`agr-return-source${returnSourceOpen ? '' : ' agr-return-source--collapsed'}`}
          aria-label={t('agreement.returnRentalSource')}>
          <div className="agr-return-source__heading">
            {returnSourceOpen && <label htmlFor={`${scope}-return-source`}>{t('agreement.returnRentalSource')}</label>}
            <button type="button" className="btn agr-return-source__toggle" aria-expanded={returnSourceOpen}
              aria-controls={`${scope}-return-source-content`}
              aria-label={t(returnSourceOpen ? 'agreement.collapseRentalSource' : 'agreement.expandRentalSource')}
              onClick={() => setReturnSourceOpen((open) => !open)}>
              {returnSourceOpen ? <ChevronLeftIcon width={18} height={18} /> : <ChevronRightIcon width={18} height={18} />}
            </button>
          </div>
          <div className="agr-return-source__content" id={`${scope}-return-source-content`} hidden={!returnSourceOpen}>
            <Dropdown id={`${scope}-return-source`} value={returnRental?.id ?? ''}
              disabled={equipmentLocked || !ready || saving || selectingReturn || customizing}
              placeholder={t(options && !options.sourceRentals?.length ? 'agreement.noOpenRentalAgreements' : 'agreement.selectRentalAgreement')}
              options={options?.sourceRentals?.length ? options.sourceRentals.map(({ id, number, customer, count, startsOn }) => ({ value: id,
                label: [number, customer].filter(Boolean).join(' · '),
                description: !count && startsOn ? t('agreement.rentalStartsOn', { date: formatDate(startsOn) }) : undefined,
              })) : [{ value: '', label: t('agreement.noOpenRentalAgreements'), disabled: true }]}
              onChange={selectReturnRental} />
            {returnRental?.summary && <RentalSourceSummary summary={{ ...returnRental.summary,
              equipment: returnRental.summary.equipment.map((line) => confirmedReturnIds.includes(line.item.id)
                ? { ...line, status: 'returned' } : line),
            }} />}
          </div>
        </aside>}
        <div className="agr-document-pane">
        <div className="agr-preview-tools">
          <div className="agr-zoom" role="group" aria-label={t('agreement.zoom')}>
            <button type="button" className="agr-zoom__step" aria-label={t('agreement.zoomOut')}
              data-tooltip={t('agreement.zoomOut')} disabled={zoom === 40} onClick={() => setZoom(zoom - 10)}>−</button>
            <button type="button" className="agr-zoom__level" aria-label={`${t('agreement.zoomReset')} (${zoom}%)`}
              data-tooltip={t('agreement.zoomReset')} onClick={() => setZoom(100)}>{zoom}%</button>
            <button type="button" className="agr-zoom__step" aria-label={t('agreement.zoomIn')}
              data-tooltip={t('agreement.zoomIn')} disabled={zoom === 160} onClick={() => setZoom(zoom + 10)}>+</button>
          </div>
        </div>
        <div ref={scrollRef} className="agr-scroll">
          <div className="agr-preview" style={{ '--agr-zoom': zoom / 100, '--agr-preview-height': `${previewHeight}px` }}>
          <fieldset ref={previewRef} className="agr-preview__content" disabled={!editing || loading || saving || selectingReturn || !ready}>
          {editing && missingProcessDates.length > 0 && <div className="agr-process-dates">
            {missingProcessDates.map(([field, label]) => <div key={field}>
              <label htmlFor={`${scope}-process-${field}`}>{t(label)}{hireDates[field].required && <span aria-hidden="true"> *</span>}</label>
              <DateInput {...hireDates[field]} id={`${scope}-process-${field}`} aria-label={t(label)} value={values[field] ?? ''} />
            </div>)}
          </div>}
          <AgreementPaper
            scope={scope}
            readOnly={!editing || printing}
            equipmentLocked
            processControls={processControls}
            onAddEquipment={processControls ? openAddMachine : undefined}
            addEquipmentDisabled={!equipmentOptions.length}
            addEquipmentHint={options && !equipmentOptions.length && (!directReturn || returnRental)
              ? t(directReturn ? 'agreement.noReturnedMachines' : 'agreement.noMoreRentalEquipment') : ''}
            hireDates={hireDates}
            machines={machines}
            kind={kind}
            sourceRentalNumbers={sourceRentalNumbers}
            paperRef={paperRef}
            printPlan={customizing ? null : printing ? pagePlans?.print : pagePlans?.screen}
            printLayout={printing}
            header={header}
            onHeaderChange={setHeader}
            template={template}
            values={values}
            onChange={changeValue}
            items={items}
            prorate={prorate}
            showEmptyEquipmentRow={showEmptyEquipmentRow && !printing}
            onItem={changeItem}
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
          {active && ready && !customizing && <div className="agr-measure" aria-hidden="true" inert>
            <AgreementPaper scope={`${scope}-measure`} readOnly equipmentLocked
              sourceRentalNumbers={sourceRentalNumbers}
              machines={machines} kind={kind} paperRef={measureRef} printPlan="measure" printLayout
              header={header} template={template} values={values} items={items} prorate={prorate} showEmptyEquipmentRow={showEmptyEquipmentRow}
              customizing={false} on={{}} />
            <AgreementPaper scope={`${scope}-measure-edit`} readOnly={!editing}
              sourceRentalNumbers={sourceRentalNumbers}
              equipmentLocked processControls={processControls}
              hireDates={hireDates}
              machines={machines} kind={kind} paperRef={editMeasureRef}
              header={header} template={template} values={values} items={items} prorate={prorate} showEmptyEquipmentRow={showEmptyEquipmentRow}
              customizing={false} on={{}} />
          </div>}
        </div>
        </div>
        </div>
      </section>

      {active && canEditCompany && editingCompany && <CustomerDetailsPanel
        customer={editingCompany}
        startEditing
        onClose={() => setEditingCompany(null)}
        onSave={saveCompany}
      />}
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
function NewAgreementPage({ canCreateRental, canCreateReturn, canViewProcess, visibleKinds, showDraft }) {
  const { state } = useLocation()
  const navigate = useNavigate()
  const drafts = showDraft ? state?.processAgreementDrafts : null
  const requestedKind = visibleKinds.includes(state?.agreementKind) ? state.agreementKind
    : !canCreateRental && canCreateReturn ? 'return' : visibleKinds[0]
  const goBack = () => navigate('/process', { state: drafts?.length ? {
    agreementMode: state?.agreementMode || 'rental', selectedProcessIds: drafts.flatMap((draft) => draft.items.map((item) => item.id)),
  } : null })
  const [tab, setTab] = useState(requestedKind)
  const [formVersions, setFormVersions] = useState({ rental: 0, return: 0 })
  const switched = useRef(false)

  // After switching, the focus moves to the chosen tab in the contract now on screen
  useEffect(() => {
    if (!switched.current || drafts?.length) return
    document.getElementById(`agr-tab-${tab}-${tab}`)?.focus()
  }, [tab, drafts])

  const onSwitch = (kind) => {
    switched.current = true
    setTab(kind)
  }

  if (drafts?.length) return <AgreementDocument
    key={`${drafts[0].id}-${requestedKind}`} scope="agr-batch-0" draft={drafts[0]}
    kind={requestedKind} active onBack={goBack} />
  return visibleKinds.map((kind) => {
    const canCreate = kind === 'rental' ? canCreateRental : canCreateReturn
    return <AgreementDocument key={`${kind}-${formVersions[kind]}`} kind={kind} active={tab === kind} allowEditing={canCreate}
      onNew={canCreate ? () => setFormVersions((current) => ({ ...current, [kind]: current[kind] + 1 })) : undefined}
      onSwitch={visibleKinds.length > 1 ? onSwitch : undefined} onBack={canViewProcess ? goBack : undefined} />
  })
}

function SavedAgreementPage({ id, archived }) {
  const { state } = useLocation()
  const navigate = useNavigate()
  const { t } = useLanguage()
  const { user } = useAuth()
  const [agreement, setAgreement] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const onBack = () => {
    if (state?.fromAgreementReport) {
      navigate(-1)
      return
    }
    if (archived) {
      navigate(`/report/agreement?view=${encodeURIComponent(id)}`)
      return
    }
    const processState = state?.agreementMode ? { agreementMode: state.agreementMode }
      : state?.fromProcessId ? { viewingProcessId: state.fromProcessId } : null
    navigate(canAccess(user, 'process') ? '/process' : '/agreement', { state: processState })
  }
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      const load = archived ? agreementReportApi.archived : agreementApi.get
      load(id, controller.signal)
        .then((row) => {
          if (controller.signal.aborted) return
          if (row) setAgreement(row)
          else setError(t('agreement.notFound'))
        })
        .catch(() => { if (!controller.signal.aborted) setError(t('agreement.loadError')) })
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [id, archived, retry, t])
  if (!agreement) return <section className="agr-card">
    <div className="agr-toolbar"><button type="button" className="btn" onClick={onBack}>{t('agreement.back')}</button></div>
    {error ? <div className="form-summary" role="alert">{error} <button type="button" className="btn" onClick={() => { setError(''); setRetry((n) => n + 1) }}>{t('customer.retry')}</button></div> : <p role="status">{t('process.loading')}</p>}
  </section>
  const startInEditMode = state?.editAgreement === true && canAccess(user, agreementModule(agreement.kind), 'edit')
  return <AgreementDocument key={agreement.id} kind={agreement.kind} active savedAgreement={agreement}
    startInEditMode={startInEditMode && !archived} archived={archived} onBack={onBack} />
}

export default function AgreementPage() {
  const { search, state } = useLocation()
  const { user } = useAuth()
  const { t } = useLanguage()
  const params = new URLSearchParams(search)
  const id = params.get('id')
  if (!canAccess(user, 'agreement')) return <p role="alert">{t('roles.noAccess')}</p>
  if (id) return <SavedAgreementPage key={`${id}-${params.has('archive')}`} id={id} archived={params.has('archive')} />
  const canViewProcess = canAccess(user, 'process')
  const visibleKinds = KINDS.filter((kind) => canAccess(user, agreementModule(kind)))
  const canCreateRental = canAccess(user, 'rentalAgreement', 'create')
  const canCreateReturn = canAccess(user, 'returnAgreement', 'create')
  const canUseDraft = state?.processAgreementDrafts?.length && canViewProcess &&
    (state.agreementKind === 'return' ? canCreateReturn : canCreateRental)
  if (params.get('view') === 'saved' && canViewProcess) return <Navigate to="/process" replace />
  return <NewAgreementPage key={canUseDraft ? 'draft' : 'new'} canCreateRental={canCreateRental} canCreateReturn={canCreateReturn}
    canViewProcess={canViewProcess} visibleKinds={visibleKinds} showDraft={Boolean(canUseDraft)} />
}
