async function request(path = '', options = {}) {
  const response = await fetch(`/api/reports${path}`, options)
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error || 'Report request failed.'), { status: response.status })
  return result.data
}

export const reportApi = {
  list: (signal) => request('', { signal }),
  remove: (id) => request(`/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
