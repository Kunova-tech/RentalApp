async function request(path = '', { body, ...options } = {}) {
  const response = await fetch(`/api/machines${path}`, {
    ...options,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  if (response.status === 204) return null
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error || 'Machine request failed.'), { fields: result.fields, status: response.status })
  return result.data
}

export const machineApi = {
  availability: (id, availability) => request(`/${encodeURIComponent(id)}/availability`, { method: 'PATCH', body: { availability } }),
  list: (signal) => request('', { signal }),
  nextTesNo: (signal, prefix) => request(prefix === undefined ? '/next-tes-no' : `/next-tes-no?${new URLSearchParams({ prefix })}`, { signal }),
  get: (id) => request(`/${encodeURIComponent(id)}`),
  serviceHistory: (id, signal) => request(`/${encodeURIComponent(id)}/service-history`, { signal }),
  addServiceRecord: (id, body) => request(`/${encodeURIComponent(id)}/service-history`, { method: 'POST', body }),
  updateServiceRecord: (id, recordId, body) => request(`/${encodeURIComponent(id)}/service-history/${encodeURIComponent(recordId)}`, { method: 'PUT', body }),
  removeServiceRecord: (id, recordId) => request(`/${encodeURIComponent(id)}/service-history/${encodeURIComponent(recordId)}`, { method: 'DELETE' }),
  create: (body) => request('', { method: 'POST', body }),
  update: (id, body) => request(`/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  condition: (id, condition) => request(`/${encodeURIComponent(id)}/condition`, { method: 'PATCH', body: { condition } }),
  remove: (id) => request(`/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  restore: (id) => request(`/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
}
