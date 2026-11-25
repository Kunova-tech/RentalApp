import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { DEMO_MACHINES } from '../../demodata/demoMachines'
import { translations } from '../../i18n/translations'

// Which fields an agreement has, in which group and order (layout "Modern clean").
// Users can add, delete, rename and move fields; their layout is remembered in
// the database on Save and used for new agreements. Browser storage is a local cache.
// Labels are the words printed on the agreement, so they stay as typed.

// place: where the group sits on the paper
//   doc   – agreement number / date list at the top right
//   card  – one of the info cards under the heading
//   info  – the grid next to the charges summary
// type: text | date | number | money
// lines: a text field that wraps onto up to this many lines (e.g. the address)
const DEFAULT_TEMPLATE = [
  {
    id: 'document',
    title: 'Agreement',
    place: 'doc',
    fields: [
      { id: 'no', label: 'Agreement No.', type: 'text' },
      { id: 'date', label: 'Date', type: 'date' },
    ],
  },
  {
    id: 'hirer',
    title: 'Hirer',
    place: 'card',
    fields: [
      { id: 'customer', label: 'Name', type: 'text' },
      { id: 'hirerRegNo', label: 'SSM / NRIC No.', type: 'text' },
      { id: 'address', label: 'Address', type: 'text', lines: 3 },
    ],
  },
  {
    id: 'contact',
    title: 'Contact',
    place: 'card',
    fields: [
      { id: 'pic', label: 'PIC', type: 'text' },
      { id: 'telNo', label: 'Tel', type: 'text' },
      { id: 'sitePic', label: 'Site PIC', type: 'text' },
      { id: 'sitePicNo', label: 'Site Tel', type: 'text' },
      { id: 'poNo', label: 'PO No.', type: 'text' },
    ],
  },
  {
    id: 'delivery',
    title: 'Delivery & Period',
    place: 'card',
    fields: [
      { id: 'deliveryTo', label: 'Site', type: 'text', lines: 3 },
      { id: 'deliveryDate', label: 'Delivery', type: 'date' },
      { id: 'hireFrom', label: 'Hire From', type: 'date' },
      { id: 'hireTo', label: 'Hire To', type: 'date' },
      { id: 'terms', label: 'Terms', type: 'text' },
    ],
  },
  {
    id: 'other',
    title: 'Other Details',
    place: 'info',
    fields: [
      { id: 'transportation', label: 'Transport', type: 'text' },
      { id: 'insurance', label: 'Insurance', type: 'text' },
      { id: 'deliveryBy', label: 'Delivered By', type: 'text' },
      { id: 'vehicleNo', label: 'Vehicle No.', type: 'text' },
      { id: 'returnNoteNo', label: 'Return Note No.', type: 'text' },
      { id: 'offHiredDate', label: 'Off-Hire Date', type: 'date' },
      { id: 'remarks', label: 'Remarks', type: 'text' },
    ],
  },
]

// Each contract (rental / return) keeps its own layout. The rental one keeps the
// name it already had, so a layout saved before the Return tab existed is kept.
const TEMPLATE_KEYS = {
  rental: 'rentalapp.agreementTemplate.v2',
  return: 'rentalapp.returnTemplate.v1',
}

// A layout saved before a built-in field could wrap (e.g. the address) gets the
// built-in number of lines, and loses removed built-in fields; anything else the
// user changed is kept
const DEFAULT_LINES = Object.fromEntries(
  DEFAULT_TEMPLATE.flatMap((s) => s.fields).filter((f) => f.lines).map((f) => [f.id, f.lines]),
)
// Built-in fields that were taken off the agreement, also from layouts saved before
const REMOVED_FIELDS = new Set(['acNo'])

const withLines = (template) =>
  template.map((s) => ({
    ...s,
    fields: s.fields
      .filter((f) => !REMOVED_FIELDS.has(f.id))
      .map((f) => (f.lines || !DEFAULT_LINES[f.id] ? f : { ...f, lines: DEFAULT_LINES[f.id] })),
  }))

function readTemplate(kind) {
  try {
    const saved = JSON.parse(localStorage.getItem(TEMPLATE_KEYS[kind]))
    return Array.isArray(saved) && saved.length ? withLines(saved) : DEFAULT_TEMPLATE
  } catch {
    return DEFAULT_TEMPLATE
  }
}

// [template, setTemplate] for one contract: every change is remembered straight away
export function useAgreementTemplate(kind = 'rental') {
  const [template, setTemplateState] = useState(() => readTemplate(kind))
  const setTemplate = useCallback((update) =>
    setTemplateState((current) => {
      const next = typeof update === 'function' ? update(current) : update
      try {
        localStorage.setItem(TEMPLATE_KEYS[kind], JSON.stringify(next))
      } catch {
        // Storage can be blocked; the layout just won't be remembered
      }
      return next
    }), [kind])
  return [template, setTemplate]
}

// Demo values for a new agreement (design only), following the sample agreement
export const DEMO_VALUES = {
  no: 'RA-00005',
  date: '2024-06-07',
  customer: 'ST Machinery Trading Sdn Bhd',
  hirerRegNo: '201901012345 (1312345-A)',
  address: 'No.6, Jalan Eko Perniagaan 1/11, Taman Eko Perniagaan, 81100 Johor Bahru, Johor',
  pic: 'Mr Jimmy',
  telNo: '012-7890 2552',
  deliveryTo: 'SILC Data Center, Nusajaya',
  deliveryDate: '2024-06-07',
  hireFrom: '2024-06-07',
  hireTo: '2024-07-06',
  terms: '30 Days',
  transportation: 'Lorry Crane',
  insurance: 'Covered by Hirer',
  mobDemob: '350.00',
  deposit: '1,500.00',
  signOwnerTitle: 'Authorised Signatory',
}

// Demo values for a new return agreement (same fields as the rental one)
export const DEMO_RETURN_VALUES = {
  ...DEMO_VALUES,
  no: 'RT-00005',
  date: '2024-07-06',
}

// The heading printed on every agreement (the rental company), the document
// title and the short terms. Editable in "Customize Fields", remembered like the layout.
const DEFAULT_COMPANY = {
  name: 'HENG WEI CONSTRUCTION EQUIPMENT SDN. BHD.',
  number: '202401024258 (1570107-H)',
  sst: '',
  address: 'No.19, Jalan Permatang 23, Taman Desa Jaya, 81100 Johor Bahru, Johor, Malaysia',
  phone: '017-996 4603',
  email: '',
}
const COMPANY_KEYS = Object.keys(DEFAULT_COMPANY)

const DEFAULT_TERMS = [
  'The Hirer shall check and refill lubrication oil, diesel and water every day before use.',
  'The equipment remains the property of the Owner and shall not be sublet, moved or modified without written consent.',
  'The Hirer is responsible for loss of or damage to the equipment during the hire period, up to the Replacement Value.',
  'Rental is charged until the equipment is returned and an Off-Hire / Return Note is issued.',
  'Payment is due within the stated terms. Full terms and conditions overleaf form part of this Agreement.',
].join('\n')

// Title and terms belong to each contract; the company is shared by both
const DOC_DEFAULTS = {
  rental: { title: 'RENTAL AGREEMENT', terms: DEFAULT_TERMS },
  return: { title: 'RETURN AGREEMENT', terms: DEFAULT_TERMS },
}

// The rental contract and the company stay under the name they already had
const HEADER_KEY = 'rentalapp.agreementHeader.v2'
const RETURN_HEADER_KEY = 'rentalapp.returnHeader.v1'

const readJson = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {}
  } catch {
    return {}
  }
}
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]))

function loadHeaders() {
  const rental = readJson(HEADER_KEY)
  const ret = readJson(RETURN_HEADER_KEY)
  return {
    company: { ...DEFAULT_COMPANY, ...pick(rental, COMPANY_KEYS) },
    docs: {
      rental: { ...DOC_DEFAULTS.rental, ...pick(rental, ['title', 'terms']) },
      return: { ...DOC_DEFAULTS.return, ...pick(ret, ['title', 'terms']) },
    },
  }
}

// One shared store, so a company change in one tab shows in the other straight away
let headers = loadHeaders()
const listeners = new Set()
const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function saveHeaders() {
  try {
    localStorage.setItem(HEADER_KEY, JSON.stringify({ ...headers.company, ...headers.docs.rental }))
    localStorage.setItem(RETURN_HEADER_KEY, JSON.stringify(headers.docs.return))
  } catch {
    // Storage can be blocked; the heading just won't be remembered
  }
}

// [header, setHeader] for one contract: company lines are shared, title and terms are its own
export function useAgreementHeader(kind = 'rental') {
  const snapshot = useSyncExternalStore(subscribe, () => headers)
  const header = useMemo(() => ({ ...snapshot.company, ...snapshot.docs[kind] }), [snapshot, kind])
  const setHeader = useCallback((key, value) => {
    headers = COMPANY_KEYS.includes(key)
      ? { ...headers, company: { ...headers.company, [key]: value } }
      : { ...headers, docs: { ...headers.docs, [kind]: { ...headers.docs[kind], [key]: value } } }
    saveHeaders()
    listeners.forEach((listener) => listener())
  }, [kind])
  return [header, setHeader]
}

// ---------- Helpers for the items and the charges ----------

const money = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// "1,500.00" → 1500; empty or not a number → 0
export const toNumber = (value) => {
  const n = Number(String(value ?? '').replace(/[,\s]/g, ''))
  return Number.isFinite(n) ? n : 0
}

export const formatMoney = (n) => money.format(n)

// Machine type in English, as printed on the agreement (e.g. "Lighting Tower")
export const machineTypeName = (type) => translations.en[`machine.type.${type}`] ?? type

// "800" → "800.00"; anything that isn't a number is left as typed
export const tidyMoney = (value) => {
  const n = Number(String(value).replace(/[,\s]/g, ''))
  return String(value).trim() && Number.isFinite(n) ? money.format(n) : value
}

// The machine with this Unit No (ignores capitals and spaces around it)
export const findMachine = (unit, machines = DEMO_MACHINES) =>
  machines.find((m) => m.unitNo.toLowerCase() === String(unit).trim().toLowerCase())

// Default description: brand + type, e.g. "Denyo Genset" (can be changed per agreement)
export const defaultTitle = (m) => `${m.brand} ${machineTypeName(m.type)}`
