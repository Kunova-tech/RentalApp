import { customerId } from '../validators/customerValidator.js'
import { json } from '../utils/http.js'

export function createCustomerRoutes(controller) {
  return async (req, res, path) => {
    if (path === '/api/customers') {
      if (req.method === 'GET') await controller.list(req, res)
      else if (req.method === 'POST') await controller.create(req, res)
      else return false
      return true
    }
    const match = path.match(/^\/api\/customers\/([^/]+)(?:\/(restore|status))?$/)
    if (!match) return false
    const id = customerId(match[1])
    if (match[2] === 'status') {
      if (req.method === 'PATCH') await controller.changeStatus(req, res, id)
      else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    const restore = match[2] === 'restore'
    if (req.method === 'POST' && restore) await controller.restore(req, res, id)
    else if (req.method === 'GET' && !restore) await controller.get(req, res, id)
    else if (req.method === 'PUT' && !restore) await controller.update(req, res, id)
    else if (req.method === 'DELETE' && !restore) await controller.remove(req, res, id)
    else json(res, 405, { error: 'Method not allowed.' })
    return true
  }
}
