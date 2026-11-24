import { json, readJson } from '../utils/http.js'

export function createAgreementRoutes(repository) {
  return async (req, res, path) => {
    if (path !== '/api/agreements/number') return false
    if (req.method !== 'POST') { json(res, 405, { error: 'Method not allowed.' }); return true }
    const body = await readJson(req)
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body?.requestId) || !['rental', 'return'].includes(body?.kind)) {
      throw Object.assign(new Error('Invalid agreement number request.'), { status: 400 })
    }
    const number = await repository.reserveNumber(body.requestId.toLowerCase(), body.kind)
    json(res, 200, { data: { number } })
    return true
  }
}
