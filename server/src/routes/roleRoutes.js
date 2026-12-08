import { json, readJson } from '../utils/http.js'
import { validateRoleId } from '../services/roleService.js'
import { requirePermission } from '../middleware/permissions.js'

export function createRoleRoutes(roles) {
  return async (req, res, path) => {
    const item = path.match(/^\/api\/roles\/([^/]+)$/)
    if (path !== '/api/roles' && !item) return false
    requirePermission(req.user, 'employee', !item && req.method === 'GET' ? 'view' : 'manage')
    if (item && req.method === 'PUT') json(res, 200, { data: await roles.update(validateRoleId(item[1]), await readJson(req)) })
    else if (!item && req.method === 'GET') {
      const data = await roles.list()
      json(res, 200, { data: req.user.role === 'super_admin' ? data : data.map(({ id, name }) => ({ id, name })) })
    }
    else if (!item && req.method === 'POST') json(res, 201, { data: await roles.create(await readJson(req)) })
    else json(res, 405, { error: 'Method not allowed.' })
    return true
  }
}
