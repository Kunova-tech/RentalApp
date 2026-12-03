import { canAccess } from '../../../src/utils/permissions.js'

const modulesByResource = {
  customers: 'company',
  machines: 'machine',
  'machine-options': 'machine',
  processes: 'process',
  agreements: 'agreement',
  reports: 'processReport',
  'agreement-reports': 'agreementReport',
}

function denied() {
  return Object.assign(new Error('You do not have permission for this action.'), { status: 403 })
}

export function requirePermission(user, module, level = 'view') {
  if (!canAccess(user, module, level)) throw denied()
}

export function authorizeBusinessRequest(req, path) {
  const resource = path.split('/')[2]
  const module = Object.hasOwn(modulesByResource, resource) && modulesByResource[resource]
  if (!module) return
  const level = req.method === 'GET' ? 'view' : 'manage'
  if (level === 'view' && path === '/api/agreements/process-links' && canAccess(req.user, 'process')) return
  requirePermission(req.user, module, level)
  if (/^\/api\/processes\/[^/]+\/agreements$/.test(path)) requirePermission(req.user, 'agreement')
  if (req.method === 'DELETE' && module === 'processReport') requirePermission(req.user, 'process', 'manage')
  if (req.method === 'DELETE' && module === 'agreementReport') requirePermission(req.user, 'agreement', 'manage')
}
