import { json } from '../utils/http.js'
import { processId } from '../validators/processValidator.js'

export function createAgreementReportRoutes(repository) {
  return async (req, res, path) => {
    if (path === '/api/agreement-reports') {
      if (req.method === 'GET') json(res, 200, { data: await repository.list() })
      else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    const match = path.match(/^\/api\/agreement-reports\/([^/]+)$/)
    if (!match) return false
    const id = processId(match[1])
    if (req.method === 'DELETE') json(res, 200, { data: await repository.remove(id, req.user) })
    else json(res, 405, { error: 'Method not allowed.' })
    return true
  }
}
