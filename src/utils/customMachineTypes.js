// Machine types added with the "+" next to Type. For now (frontend only) they are
// kept in this browser; the server still accepts only MACHINE_TYPES, so a machine
// with an added type can't be saved until the backend stores these types too.
const KEY = 'rentalapp.customMachineTypes.v1'

export const isCustomType = (type) => String(type).startsWith('custom-')

export function readCustomTypes() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY))
    return Array.isArray(list) ? list.filter((x) => x && isCustomType(x.id) && x.en && x.zh) : []
  } catch {
    return []
  }
}

export function saveCustomTypes(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Storage can be blocked; the type then lasts until the page is reloaded
  }
}

// A new type with a short unique id (fits the 40-character type column); the random
// part keeps ids apart when several types are added in the same moment
export const newCustomType = (en, zh) => ({
  id: `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  en,
  zh,
})

