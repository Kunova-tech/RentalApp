import { json, readJson } from '../utils/http.js'
import { MACHINE_LIMITS, MACHINE_NUMBER_PREFIX, normalizeMachinePrefix } from '../../../src/utils/machines.js'

export function createMachineOptionRoutes(repository) {
  return async (req, res, path) => {
    if (path === '/api/machine-options/no-prefix') {
      if (req.method === 'GET') json(res, 200, { data: await repository.defaultPrefix() ?? MACHINE_NUMBER_PREFIX })
      else if (req.method === 'POST') {
        const prefix = normalizeMachinePrefix((await readJson(req))?.prefix)
        if (prefix === null) throw Object.assign(new Error('Invalid machine number prefix.'), { status: 400 })
        json(res, 200, { data: await repository.saveDefaultPrefix(prefix) })
      } else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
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
