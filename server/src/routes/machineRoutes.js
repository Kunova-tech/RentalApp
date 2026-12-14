import { machineId } from '../validators/machineValidator.js'
import { json } from '../utils/http.js'

export function createMachineRoutes(controller) {
  return async (req, res, path) => {
    if (path !== '/api/machines' && !path.startsWith('/api/machines/')) return false
    if (path === '/api/machines/next-tes-no' && req.method === 'GET') {
      await controller.nextTesNo(req, res)
      return true
    }
    if (path === '/api/machines') {
      if (req.method === 'GET') await controller.list(req, res)
      else if (req.method === 'POST') await controller.create(req, res)
      else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    const record = path.match(/^\/api\/machines\/([^/]+)\/service-history\/([^/]+)$/)
    if (record) {
      const id = machineId(record[1])
      const recordId = machineId(record[2])
      if (req.method === 'PUT') await controller.updateServiceRecord(req, res, id, recordId)
      else if (req.method === 'DELETE') await controller.removeServiceRecord(req, res, id, recordId)
      else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    const match = path.match(/^\/api\/machines\/([^/]+)(?:\/(restore|condition|availability|service-history))?$/)
    if (!match) { json(res, 404, { error: 'API endpoint not found.' }); return true }
    const id = machineId(match[1])
    const action = match[2]
    if (req.method === 'GET' && action === 'service-history') await controller.listServiceHistory(req, res, id)
    else if (req.method === 'POST' && action === 'service-history') await controller.addServiceRecord(req, res, id)
    else if (req.method === 'PATCH' && action === 'availability') await controller.changeAvailability(req, res, id)
    else if (req.method === 'GET' && !action) await controller.get(req, res, id)
    else if (req.method === 'PUT' && !action) await controller.update(req, res, id)
    else if (req.method === 'DELETE' && !action) await controller.remove(req, res, id)
    else if (req.method === 'POST' && action === 'restore') await controller.restore(req, res, id)
    else if (req.method === 'PATCH' && action === 'condition') await controller.changeCondition(req, res, id)
    else json(res, 405, { error: 'Method not allowed.' })
    return true
  }
}
