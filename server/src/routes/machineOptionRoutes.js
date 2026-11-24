import { json, readJson } from '../utils/http.js'
import { MACHINE_LIMITS } from '../../../src/utils/machines.js'

export function createMachineOptionRoutes(repository) {
  return async (req, res, path) => {
    if (path !== '/api/machine-options') return false
    if (req.method === 'GET') json(res, 200, { data: await repository.list() })
    else if (req.method === 'POST' || req.method === 'DELETE') {
      const body = await readJson(req)
      const kind = body?.kind
      const names = req.method === 'POST' ? body?.names : [body?.name]
      if (!['type', 'brand', 'model'].includes(kind) || !Array.isArray(names) ||
        !names.length || names.length > 10 || names.some((name) =>
          typeof name !== 'string' || !name.trim() || name.trim().length > MACHINE_LIMITS[kind])) {
        throw Object.assign(new Error('Please enter valid machine option names.'), { status: 400 })
      }
      if (req.method === 'POST') json(res, 201, { data: await repository.add(kind, names.map((name) => name.trim())) })
      else json(res, 200, { data: await repository.remove(kind, names[0].trim()) })
    } else json(res, 405, { error: 'Method not allowed.' })
    return true
  }
}
