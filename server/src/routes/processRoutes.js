import { json, readJson } from '../utils/http.js'
import { processId } from '../validators/processValidator.js'
import { machineId } from '../validators/machineValidator.js'

export function createProcessRoutes(service) {
  return async (req, res, path) => {
    if (path === '/api/processes/batch') {
      if (req.method === 'POST') json(res, 201, { data: await service.createBatch(await readJson(req), req.user) })
      else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    if (path === '/api/processes/next-number') {
      if (req.method === 'GET') json(res, 200, { data: await service.nextNumber() })
      else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    if (path === '/api/processes') {
      if (req.method === 'GET') {
        const selected = new URL(req.url, 'http://localhost').searchParams.get('machineId')
        json(res, 200, { data: await service.list(selected === null ? undefined : machineId(selected)) })
      }
      else if (req.method === 'POST') json(res, 201, { data: await service.create(await readJson(req), req.user) })
      else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    const match = path.match(/^\/api\/processes\/([^/]+)(\/(?:status|return))?$/)
    if (!match) return false
    const id = processId(match[1])
    if (match[2] === '/return') {
      if (req.method === 'PATCH') json(res, 200, { data: await service.confirmReturn(id) })
      else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    if (match[2]) {
      if (req.method === 'PATCH') json(res, 200, { data: await service.changeStatus(id, await readJson(req)) })
      else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    if (req.method === 'GET') json(res, 200, { data: await service.get(id) })
    else if (req.method === 'PUT') json(res, 200, { data: await service.update(id, await readJson(req)) })
    else if (req.method === 'DELETE') json(res, 200, { data: await service.remove(id, req.user) })
    else json(res, 405, { error: 'Method not allowed.' })
    return true
  }
}
