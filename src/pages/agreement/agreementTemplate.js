import { useCallback, useState } from 'react'
import { DEMO_MACHINES } from '../../demodata/demoMachines'
import { machineTypeLabel } from '../../utils/machineOptions'
import { rentalPeriodUnits } from '../../utils/rentalPeriod'

// Which fields an agreement has, in which group and order (layout "Modern clean").
// Users can add, delete, rename and move fields; their layout is remembered in
// the database on Save and used for new agreements. Unsaved edits stay in memory.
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

// Start each document with built-in defaults; AgreementPage loads database defaults.
export function useAgreementTemplate() {
  const [template, setTemplateState] = useState(() => structuredClone(DEFAULT_TEMPLATE))
  const setTemplate = useCallback((update) =>
    setTemplateState((current) => {
      const next = typeof update === 'function' ? update(current) : update
      return withLines(next)
    }), [])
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
  address: 'No.17, Jalan Maju 5, Taman Perindustrian Cemerlang, 81100 Ulu Tiram, Johor',
  phone: '017-996 4603',
  email: '',
}

const DEFAULT_TERMS = [
  'The Hirer shall check and refill lubrication oil, diesel and water every day before use.',
  'The equipment remains the property of the Owner and shall not be sublet, moved or modified without written consent.',
  'The Hirer is responsible for loss of or damage to the equipment during the hire period, up to the Replacement Value.',
  'Rental is charged until the equipment is returned and an Off-Hire / Return Note is issued.',
  'Payment is due within the stated terms. Full terms and conditions overleaf form part of this Agreement.',
].join('\n')

// Built-in titles and terms for each contract.
const DOC_DEFAULTS = {
  rental: { title: 'RENTAL AGREEMENT', terms: DEFAULT_TERMS },
  return: { title: 'RETURN AGREEMENT', terms: DEFAULT_TERMS },
}

// Document-local state prevents earlier previews or unsaved edits overriding defaults.
export function useAgreementHeader(kind = 'rental') {
  const [header, setHeaderState] = useState(() => ({ ...DEFAULT_COMPANY, ...DOC_DEFAULTS[kind] }))
  const setHeader = useCallback((key, value) => {
    setHeaderState((current) => ({ ...current, [key]: value }))
  }, [])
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

export function agreementCharges(items, values, prorate) {
  if (!prorate) {
    const amounts = items.map((item) => toNumber(item.rate) * toNumber(item.qty))
    const rental = amounts.reduce((sum, amount) => sum + amount, 0)
    return { amounts, rental, total: rental + toNumber(values.mobDemob) }
  }
  const hireFrom = values.hireFrom || values.deliveryDate
  const lineCents = items.map((item) => {
    const units = rentalPeriodUnits(item.per, hireFrom, values.hireTo)
    return Math.round(Math.round(toNumber(item.rate) * 100) * toNumber(item.qty) * units)
  })
  const rentalCents = lineCents.reduce((sum, cents) => sum + cents, 0)
  return {
    amounts: lineCents.map((cents) => cents / 100),
    rental: rentalCents / 100,
    total: (rentalCents + Math.round(toNumber(values.mobDemob) * 100)) / 100,
  }
}

// "800" → "800.00"; anything that isn't a number is left as typed
export const tidyMoney = (value) => {
  const n = Number(String(value).replace(/[,\s]/g, ''))
  return String(value).trim() && Number.isFinite(n) ? money.format(n) : value
}

// The machine with this Unit No (ignores capitals and spaces around it)
export const findMachine = (unit, machines = DEMO_MACHINES) =>
  machines.find((m) => m.unitNo.toLowerCase() === String(unit).trim().toLowerCase())

// Default description: brand + type, e.g. "Denyo Genset" (can be changed per agreement)
export const defaultTitle = (m) => `${m.brand} ${machineTypeLabel(m.type)}`
