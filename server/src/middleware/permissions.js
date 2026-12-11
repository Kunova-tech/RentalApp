import { canAccess, canDeleteAgreementReport, CRUD_MODULES } from '../../../src/utils/permissions.js'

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
  if ((req.method === 'GET' || req.method === 'POST') && /^\/api\/machines\/[^/]+\/service-history$/.test(path)) {
    requirePermission(req.user, 'machine')
    return
  }
  if (req.method === 'GET' && path === '/api/processes' &&
    new URL(req.url, 'http://localhost').searchParams.has('machineId')) {
    requirePermission(req.user, 'machineRentalHistory')
    return
  }
  const resource = path.split('/')[2]
  const module = Object.hasOwn(modulesByResource, resource) && modulesByResource[resource]
  if (!module) return
  const restore = req.method === 'POST' && /^(?:\/api\/customers|\/api\/machines)\/[^/]+\/restore$/.test(path)
  const action = restore ? 'delete' : ({ GET: 'view', POST: 'create', PUT: 'edit', PATCH: 'edit', DELETE: 'delete' }[req.method] ?? 'view')
  const level = CRUD_MODULES.includes(module) ? action : action === 'view' || module === 'agreement' ? 'view' : 'manage'
  if (level === 'view' && path === '/api/agreements/process-links' && canAccess(req.user, 'process')) return
  requirePermission(req.user, module, level)
  if (/^\/api\/processes\/[^/]+\/agreements$/.test(path)) requirePermission(req.user, 'agreement')
  if (req.method === 'DELETE' && module === 'processReport') requirePermission(req.user, 'process', 'delete')
  if (req.method === 'DELETE' && module === 'agreementReport' &&
    !['rental', 'return'].some((kind) => canDeleteAgreementReport(req.user, kind))) throw denied()
}
