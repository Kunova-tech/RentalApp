import { json, readJson } from '../utils/http.js'
import { validateRoleId } from '../services/roleService.js'
import { requirePermission } from '../middleware/permissions.js'

export function createRoleRoutes(roles) {
  return async (req, res, path) => {
    const item = path.match(/^\/api\/roles\/([^/]+)$/)
    if (path !== '/api/roles' && !item) return false
    requirePermission(req.user, 'employee')
    if (item && req.method === 'PUT') json(res, 200, { data: await roles.update(validateRoleId(item[1]), await readJson(req)) })
    else if (!item && req.method === 'GET') json(res, 200, { data: await roles.list() })
    else if (!item && req.method === 'POST') json(res, 201, { data: await roles.create(await readJson(req)) })
    else json(res, 405, { error: 'Method not allowed.' })
    return true
  }
}
