// Small helpers shared by the Customer table and the customer details panel.

// Type is not typed in: a customer with a company name is a company, otherwise an individual
export const typeOf = (c) => (c.company ? 'company' : 'individual')

// Some customers only have company details: they are shown by company name
// and their company location
export const displayNameOf = (c) => c.name || c.company
export const placeOf = (c) => c.location || c.companyLocation

// State used by the Location filter: the part after the last comma
// ("Shah Alam, Selangor" → "Selangor"), or the whole place ("Kuala Lumpur")
export const stateOf = (c) => {
  const place = placeOf(c)
  return place.includes(',') ? place.split(',').pop().trim() : place.trim()
}

// Every customer with its worked-out name, place, type and state
export const withDerived = (list) =>
  list.map((c) => ({ ...c, displayName: displayNameOf(c), place: placeOf(c), type: typeOf(c), state: stateOf(c) }))

// First letters of the first two words, e.g. "Tan Wei Ming" → "TW"
export function initials(name) {
  return name
    .split(/\s+/)
    .filter((word) => /^[A-Za-z]/.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

// ---------- Form rules, shared by Add Customer and Edit Customer ----------

// Every field of the customer form, in the order they appear
export const CUSTOMER_FIELD_ORDER = [
  'name',
  'phone',
  'location',
  'company',
  'companyNo',
  'companyLocation',
  'rep',
  'repPhone',
]
export const CUSTOMER_FIELD_LIMITS = {
  name: 120, phone: 40, location: 255, company: 255,
  companyNo: 120, companyLocation: 255, rep: 120, repPhone: 40,
}
const CUSTOMER_FIELDS = ['name', 'phone', 'location']
export const COMPANY_FIELDS = ['company', 'companyNo', 'companyLocation', 'rep', 'repPhone']
export const COMPANY_REQUIRED_FIELDS = ['company', 'companyNo', 'companyLocation']
const CUSTOMER_REQUIRED = { name: 'error.name', phone: 'error.phone', location: 'error.location' }
const COMPANY_REQUIRED = {
  company: 'error.company', companyNo: 'error.companyNo', companyLocation: 'error.companyLocation',
}
const PHONES = ['phone', 'repPhone']

const filled = (values, fields) => fields.some((k) => values[k].trim())

// A customer needs customer details, company details, or both:
// - once any customer field is filled, name, phone and location are all needed
// - once any company field is filled, company name, number and address are needed
// - representative name and phone are optional; a provided phone is format checked
// - with nothing at all, Save explains the alternative group on every required field
// Returns the translation key of the problem with one field, or '' when fine.
// Phones accept spaces, dashes, brackets and "+"; only the digits are counted.
export function problemWith(name, values, { onSave = false } = {}) {
  const v = values[name].trim()
  if (v.length > CUSTOMER_FIELD_LIMITS[name]) return 'error.tooLong'
  const hasCustomer = filled(values, CUSTOMER_FIELDS)
  const hasCompany = filled(values, COMPANY_FIELDS)
  if (!v) {
    if (CUSTOMER_REQUIRED[name] && hasCustomer) return CUSTOMER_REQUIRED[name]
    if (COMPANY_REQUIRED[name] && hasCompany) return COMPANY_REQUIRED[name]
    if (onSave && !hasCustomer && !hasCompany) {
      return CUSTOMER_REQUIRED[name] || COMPANY_REQUIRED[name] || ''
    }
    return ''
  }
  if (PHONES.includes(name)) {
    const digits = v.replace(/\D/g, '').length
    if (digits < 9 || digits > 12) return 'error.phoneFormat'
  }
  return ''
}
