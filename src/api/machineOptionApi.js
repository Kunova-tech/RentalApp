async function request({ signal, body, method = 'POST' } = {}) {
  const response = await fetch('/api/machine-options', {
    signal,
    ...(body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error || 'Machine options request failed.'), { status: response.status })
  return result.data
}

export const machineOptionApi = {
  list: (signal) => request({ signal }),
  add: (kind, names) => request({ body: { kind, names } }),
  remove: (kind, name) => request({ method: 'DELETE', body: { kind, name } }),
}
