export const agreementApi = {
  async rentalOptions(signal) {
    const response = await fetch('/api/agreements/rental-options', { signal, cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to load rental options.')
    return result.data
  },
  async returnOptions(signal) {
    const response = await fetch('/api/agreements/return-options', { signal, cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to load return options.')
    return result.data
  },
  async returnSource(processId) {
    const response = await fetch(`/api/agreements/return-source/${processId}`, { cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to load the return draft.')
    return result.data
  },
  async returnRental(id) {
    const response = await fetch(`/api/agreements/return-rental/${encodeURIComponent(id)}`, { cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to load the rental agreement.')
    return result.data
  },
  async defaults(kind, signal) {
    const response = await fetch(`/api/agreements/defaults/${kind}`, { signal, cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to load agreement defaults.')
    return result.data
  },
  async saveDefaults(kind, configuration) {
    const response = await fetch(`/api/agreements/defaults/${kind}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(configuration),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to save the agreement layout.')
  },
  async processLinks(signal) {
    const response = await fetch('/api/agreements/process-links', { signal, cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to load agreements.')
    return result.data
  },
  async nextNumber(signal) {
    const response = await fetch('/api/agreements/number', { signal, cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to generate agreement number.')
    return result.data.number
  },
  async forProcess(id, signal) {
    const response = await fetch(`/api/processes/${id}/agreements`, { signal, cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to load agreements.')
    return result.data
  },
  async get(id, signal) {
    const response = await fetch(`/api/agreements/${id}`, { signal, cache: 'no-store' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to load agreement.')
    return result.data
  },
  async save(id, kind, snapshot, autoNumber = false, saveDefaults = false, processCompanyId, verifyReturns, equipmentEditToken) {
    const response = await fetch(`/api/agreements/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, snapshot, autoNumber, saveDefaults, processCompanyId, verifyReturns, equipmentEditToken }),
    })
    const result = await response.json()
    if (!response.ok) throw Object.assign(new Error(result.error || 'Unable to save agreement.'), { fields: result.fields })
    return result.data
  },
  closeEquipmentEdit(id, token) {
    return fetch(`/api/agreements/${encodeURIComponent(id)}/lock-equipment`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }), keepalive: true,
    })
  },
  async reserveNumber(requestId, kind, signal) {
    const response = await fetch('/api/agreements/number', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, kind }), signal,
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to generate agreement number.')
    return result.data.number
  },
}
