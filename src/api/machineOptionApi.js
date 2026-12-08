async function request({ signal, body, method = 'POST', path = '' } = {}) {
  const response = await fetch(`/api/machine-options${path}`, {
    signal,
    ...(body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error || 'Machine options request failed.'), { status: response.status })
  return result.data
}

export const machineOptionApi = {
  list: (signal) => request({ signal }),
  defaultPrefix: (signal) => request({ signal, path: '/no-prefix' }),
  saveDefaultPrefix: (prefix) => request({ path: '/no-prefix', body: { prefix } }),
  add: (kind, names) => request({ body: { kind, names } }),
  remove: (kind, name) => request({ method: 'DELETE', body: { kind, name } }),
}
