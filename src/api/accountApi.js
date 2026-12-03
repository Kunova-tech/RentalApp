async function request(path, body, method = 'POST') {
  const response = await fetch(`/api${path}`, body === undefined ? { method: method === 'POST' ? 'GET' : method } : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error || 'Request failed.'), { status: response.status })
  return result.data
}
export const accountApi = {
  login: (values) => request('/auth/login', values),
  me: () => request('/auth/me'),
  logout: () => request('/auth/logout', {}),
  list: () => request('/employees'),
  status: (id, status) => request(`/employees/${encodeURIComponent(id)}/status`, { status }, 'PATCH'),
  create: (values) => request('/employees', values),
  update: (id, values) => request(`/employees/${encodeURIComponent(id)}`, values, 'PUT'),
  get: (id) => request(`/employees/${encodeURIComponent(id)}`),
  remove: (id) => request(`/employees/${encodeURIComponent(id)}`, undefined, 'DELETE'),
  roles: () => request('/roles'),
  createRole: (values) => request('/roles', values),
  updateRole: (id, values) => request(`/roles/${encodeURIComponent(id)}`, values, 'PUT'),
}
