async function request(path = '', options = {}) {
  const response = await fetch(`/api/agreement-reports${path}`, { cache: 'no-store', ...options })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error || 'Agreement report request failed.'), { status: response.status, fields: result.fields })
  return result.data
}

export const agreementReportApi = {
  list: (signal) => request('', { signal }),
  archived: (id, signal) => request(`/${encodeURIComponent(id)}`, { signal }),
  remove: (id) => request(`/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
