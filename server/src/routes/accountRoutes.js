import { json, readJson } from '../utils/http.js'
import { requirePermission } from '../middleware/permissions.js'

export function createAccountRoutes(accounts, processDebug) {
  const attempts = new Map()
  const cookie = (req, value, maxAge) => `rental_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${req.socket?.encrypted ? '; Secure' : ''}`
  return async (req, res, path) => {
    const employeeItem = path.match(/^\/api\/employees\/([^/]+)(\/status)?$/)
    if (!path.startsWith('/api/auth/') && path !== '/api/employees' && !employeeItem) return false
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'POST' && path === '/api/auth/login') {
      const key = req.socket?.remoteAddress || 'local'
      const now = Date.now()
      for (const [address, value] of attempts) if (value.until <= now) attempts.delete(address)
      const attempt = attempts.get(key) || { count: 0, until: now + 15 * 60000 }
      if (attempt.count >= 10) throw Object.assign(new Error('Too many attempts. Try again in 15 minutes.'), { status: 429 })
      attempt.count += 1
      attempts.set(key, attempt)
      const body = await readJson(req)
      const { user, token, maxAge } = await accounts.login(body)
      attempts.delete(key)
      res.setHeader('Set-Cookie', cookie(req, token, maxAge))
      json(res, 200, { data: { ...user, processDebug } })
    } else if (req.method === 'POST' && path === '/api/auth/logout') {
      await readJson(req)
      await accounts.logout(req)
      res.setHeader('Set-Cookie', cookie(req, '', 0))
      json(res, 200, { data: null })
    } else {
      const user = await accounts.authenticate(req)
      if (path === '/api/auth/me' && req.method === 'GET') json(res, 200, { data: { ...user, processDebug } })
      else if (path === '/api/employees' || employeeItem) {
        requirePermission(user, 'employee', req.method === 'GET' && !employeeItem?.[2] ? 'view' : 'manage')
        if (employeeItem) {
          const id = employeeItem[1]
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw Object.assign(new Error('Invalid employee ID.'), { status: 400 })
          if (employeeItem[2]) {
            if (req.method === 'PATCH') json(res, 200, { data: await accounts.changeStatus(id.toLowerCase(), await readJson(req)) })
            else json(res, 405, { error: 'Method not allowed.' })
          }
          else if (req.method === 'PUT') json(res, 200, { data: await accounts.update(id.toLowerCase(), await readJson(req), user) })
          else if (req.method === 'GET') json(res, 200, { data: await accounts.get(id.toLowerCase()) })
          else if (req.method === 'DELETE') json(res, 200, { data: await accounts.remove(id.toLowerCase()) })
          else json(res, 405, { error: 'Method not allowed.' })
        }
        else if (req.method === 'GET') json(res, 200, { data: await accounts.list() })
        else if (req.method === 'POST') json(res, 201, { data: await accounts.create(await readJson(req)) })
        else json(res, 405, { error: 'Method not allowed.' })
      } else json(res, 404, { error: 'API endpoint not found.' })
    }
    return true
  }
}
