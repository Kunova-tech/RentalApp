async function request(path = '', { body, ...options } = {}) {
  const response = await fetch(`/api/processes${path}`, {
    ...options,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error || 'Process request failed.'), { fields: result.fields, status: response.status })
  return result.data
}
export const processApi = {
  nextNumber: (signal) => request('/next-number', { signal }),
  confirmReturn: (id) => request(`/${encodeURIComponent(id)}/return`, { method: 'PATCH' }),
  list: (signal) => request('', { signal }),
  forMachine: (machineId, signal) => request(`?machineId=${encodeURIComponent(machineId)}`, { signal }),
  status: (id, status) => request(`/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } }),
  get: (id) => request(`/${encodeURIComponent(id)}`),
  create: (body) => request('', { method: 'POST', body }),
  createBatch: (body) => request('/batch', { method: 'POST', body }),
  update: (id, body) => request(`/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  remove: (id) => request(`/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
