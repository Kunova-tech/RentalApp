// Read legacy browser-only type names so users can still select and save them.
const KEY = 'rentalapp.customMachineTypes.v1'

export const isCustomType = (type) => String(type).startsWith('custom-')

export function readCustomTypes() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY))
    return Array.isArray(list) ? list.filter((x) => x && isCustomType(x.id) && x.en) : []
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
export const newCustomType = (en) => ({
  id: `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  en,
})

