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
