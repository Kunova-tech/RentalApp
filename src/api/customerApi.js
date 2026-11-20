async function request(path = '', { body, ...options } = {}) {
  const response = await fetch(`/api/customers${path}`, {
    ...options,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  if (response.status === 204) return null
  const result = await response.json()
  if (!response.ok) {
    throw Object.assign(new Error(result.error || 'Customer request failed.'), { fields: result.fields, status: response.status })
  }
  return result.data
}

export const customerApi = {
  list: (signal) => request('', { signal }),
  status: (id, status) => request(`/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } }),
  create: (body) => request('', { method: 'POST', body }),
  update: (id, body) => request(`/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  remove: (id) => request(`/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  restore: (id) => request(`/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
}
