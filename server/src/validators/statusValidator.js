export function validateStatus(body) {
  if (!body || !['enable', 'disable'].includes(body.status)) {
    throw Object.assign(new Error('Status must be enable or disable.'), { status: 400 })
  }
  return body.status
}
