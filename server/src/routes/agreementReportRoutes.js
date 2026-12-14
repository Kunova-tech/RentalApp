import { json } from '../utils/http.js'
import { processId } from '../validators/processValidator.js'
import { agreementModule, canDeleteAgreementReport } from '../../../src/utils/permissions.js'
import { requirePermission } from '../middleware/permissions.js'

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
    if (req.method === 'GET') {
      const archived = await repository.getArchived(id)
      if (archived) requirePermission(req.user, agreementModule(archived.kind))
      json(res, 200, { data: archived })
    } else if (req.method === 'DELETE') {
      const deleted = await repository.remove(id, req.user, (kind) => {
        if (!canDeleteAgreementReport(req.user, kind)) {
          throw Object.assign(new Error('You do not have permission for this action.'), { status: 403 })
        }
      })
      json(res, 200, { data: deleted })
    }
    else json(res, 405, { error: 'Method not allowed.' })
    return true
  }
}
