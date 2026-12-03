export const DEFAULT_ROLE_ID = 'employee'
export const PERMISSION_MODULES = {
  company: 'nav.customer',
  machine: 'nav.machine',
  process: 'nav.process',
  rentalAgreement: 'agreement.tab.rental',
  returnAgreement: 'agreement.tab.return',
  processReport: 'nav.processReport',
  agreementReport: 'nav.agreementReport',
}
export const DEFAULT_PERMISSIONS = Object.fromEntries(Object.keys(PERMISSION_MODULES).map((module) => [module, 'manage']))
export const PERMISSION_LEVELS = ['none', 'view', 'manage']
export const CRUD_ACTIONS = ['view', 'create', 'edit', 'delete']
export const CRUD_MODULES = ['company', 'machine', 'process', 'rentalAgreement', 'returnAgreement']
export const agreementModule = (kind) => kind === 'return' ? 'returnAgreement' : 'rentalAgreement'

export function permissionActions(permissions, module) {
  const value = permissions?.[module] ?? (module.endsWith('Agreement') ? permissions?.agreement : undefined)
  if (Array.isArray(value)) return value
  if (value === 'manage') return CRUD_ACTIONS
  return value === 'view' ? ['view'] : []
}

export function canAccess(user, module, level = 'view') {
  if (user?.role === 'super_admin') return true
  if (!user || module === 'employee') return false
  if (module === 'agreement') return canAccess(user, 'rentalAgreement', level) || canAccess(user, 'returnAgreement', level)
  const actions = permissionActions(user.permissions, module)
  return level === 'manage' ? CRUD_ACTIONS.every((action) => actions.includes(action))
    : actions.includes('view') && actions.includes(level)
}
