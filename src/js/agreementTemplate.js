import { useState } from 'react'
import { DEMO_MACHINES } from './demoMachines'
import { translations } from './translations'

// Which fields an agreement has, in which group and order (layout "Modern clean").
// Users can add, delete, rename and move fields; their layout is remembered in
// this browser and used for every new agreement (the backend will store it later).
// Labels are the words printed on the agreement, so they stay as typed.

// place: where the group sits on the paper
//   doc   – agreement number / date list at the top right
//   card  – one of the info cards under the heading
//   info  – the grid next to the charges summary
// type: text | date | number | money
const DEFAULT_TEMPLATE = [
  {
    id: 'document',
    title: 'Agreement',
    place: 'doc',
    fields: [
      { id: 'no', label: 'Agreement No.', type: 'text' },
      { id: 'date', label: 'Date', type: 'date' },
      { id: 'acNo', label: 'A/C No.', type: 'text' },
    ],
  },
  {
    id: 'hirer',
    title: 'Hirer',
    place: 'card',
    fields: [
      { id: 'customer', label: 'Name', type: 'text' },
      { id: 'hirerRegNo', label: 'SSM / NRIC No.', type: 'text' },
      { id: 'address', label: 'Address', type: 'text' },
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
      { id: 'deliveryTo', label: 'Site', type: 'text' },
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

// Stored under a new name for this layout, so a layout saved for the old design isn't mixed in
const KEY = 'rentalapp.agreementTemplate.v2'

function readTemplate() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    return Array.isArray(saved) && saved.length ? saved : DEFAULT_TEMPLATE
  } catch {
    return DEFAULT_TEMPLATE
  }
}

// [template, setTemplate]: every change is remembered straight away
export function useAgreementTemplate() {
  const [template, setTemplateState] = useState(readTemplate)
  const setTemplate = (update) =>
    setTemplateState((current) => {
      const next = typeof update === 'function' ? update(current) : update
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // Storage can be blocked; the layout just won't be remembered
      }
      return next
    })
  return [template, setTemplate]
}

// Demo values for a new agreement (design only), following the sample agreement
export const DEMO_VALUES = {
  no: 'RA-00005',
  date: '2024-06-07',
  acNo: '00010',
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

// The heading printed on every agreement (the rental company), the document
// title and the short terms. Editable in "Customize Fields", remembered like the layout.
const DEFAULT_HEADER = {
  name: 'HENG WEI CONSTRUCTION EQUIPMENT SDN. BHD.',
  number: '202401024258 (1570107-H)',
  sst: '',
  address: 'No.19, Jalan Permatang 23, Taman Desa Jaya, 81100 Johor Bahru, Johor, Malaysia',
  phone: '017-996 4603',
  email: '',
  title: 'RENTAL AGREEMENT',
  terms: [
    'The Hirer shall check and refill lubrication oil, diesel and water every day before use.',
    'The equipment remains the property of the Owner and shall not be sublet, moved or modified without written consent.',
    'The Hirer is responsible for loss of or damage to the equipment during the hire period, up to the Replacement Value.',
    'Rental is charged until the equipment is returned and an Off-Hire / Return Note is issued.',
    'Payment is due within the stated terms. Full terms and conditions overleaf form part of this Agreement.',
  ].join('\n'),
}

const HEADER_KEY = 'rentalapp.agreementHeader.v2'

export function useAgreementHeader() {
  const [header, setHeaderState] = useState(() => {
    try {
      return { ...DEFAULT_HEADER, ...JSON.parse(localStorage.getItem(HEADER_KEY)) }
    } catch {
      return DEFAULT_HEADER
    }
  })
  const setHeader = (key, value) =>
    setHeaderState((current) => {
      const next = { ...current, [key]: value }
      try {
        localStorage.setItem(HEADER_KEY, JSON.stringify(next))
      } catch {
        // Storage can be blocked; the heading just won't be remembered
      }
      return next
    })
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
export const findMachine = (unit) =>
  DEMO_MACHINES.find((m) => m.unitNo.toLowerCase() === String(unit).trim().toLowerCase())

// Default description: brand + type, e.g. "Denyo Genset" (can be changed per agreement)
export const defaultTitle = (m) => `${m.brand} ${machineTypeName(m.type)}`

// Logo stand-in: first letters of the first two words, e.g. "HENG WEI …" → "HW"
export const initialsOf = (name) =>
  name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
