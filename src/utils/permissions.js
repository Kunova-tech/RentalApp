export const DEFAULT_ROLE_ID = 'employee'
export const PERMISSION_MODULES = {
  company: 'nav.customer',
  machine: 'nav.machine',
  machineRentalHistory: 'roles.machineRentalHistory',
  employee: 'nav.employee',
  process: 'nav.process',
  rentalAgreement: 'agreement.tab.rental',
  returnAgreement: 'agreement.tab.return',
  processReport: 'nav.processReport',
  agreementReport: 'nav.agreementReport',
}
export const DEFAULT_PERMISSIONS = {
  ...Object.fromEntries(Object.keys(PERMISSION_MODULES).map((module) => [module, 'manage'])),
  machineRentalHistory: 'view',
  employee: 'none',
}
export const PERMISSION_LEVELS = ['none', 'view', 'manage']
export const CRUD_ACTIONS = ['view', 'create', 'edit', 'delete']
export const CRUD_MODULES = ['company', 'machine', 'process', 'rentalAgreement', 'returnAgreement']
export const VIEW_ONLY_MODULES = ['machineRentalHistory', 'employee']
export const PROCESS_DEBUG_MODULES = ['process', 'processReport']
export const agreementModule = (kind) => kind === 'return' ? 'returnAgreement' : 'rentalAgreement'

export function isAgreementActionPaused(module, action) {
  return ['agreement', 'rentalAgreement', 'returnAgreement'].includes(module) &&
    action === 'delete'
}

export function permissionActions(permissions, module) {
  if (module === 'machineRentalHistory') {
    // Existing roles used Process View for the machine history panel.
    const value = permissions?.machineRentalHistory
    if (value === undefined) return permissionActions(permissions, 'process').filter((action) => action === 'view')
    return value === 'view' || (Array.isArray(value) && value.includes('view')) ? ['view'] : []
  }
  const value = permissions?.[module] ?? (module.endsWith('Agreement') ? permissions?.agreement : undefined)
  if (Array.isArray(value)) {
    return CRUD_MODULES.includes(module) && value.includes('delete') && !value.includes('edit')
      ? value.filter((action) => action !== 'delete')
      : value
  }
  if (value === 'manage') return CRUD_ACTIONS
  return value === 'view' ? ['view'] : []
}

export function canAccess(user, module, level = 'view') {
  if (isAgreementActionPaused(module, level)) return false
  if (user?.processDebug === false && PROCESS_DEBUG_MODULES.includes(module)) return false
  if (user?.role === 'super_admin') return true
  if (!user) return false
  if (module === 'employee') return level === 'view' && user.permissions?.employee === 'view'
  if (module === 'machineRentalHistory' && !canAccess(user, 'machine')) return false
  if (module === 'agreement') return canAccess(user, 'rentalAgreement', level) || canAccess(user, 'returnAgreement', level)
  const actions = permissionActions(user.permissions, module)
  return level === 'manage' ? CRUD_ACTIONS.every((action) => actions.includes(action))
    : actions.includes('view') && actions.includes(level)
}

export function canSaveAgreementDefaults(user, kind) {
  if (user?.role === 'super_admin') return true
  const actions = permissionActions(user?.permissions, agreementModule(kind))
  return actions.includes('view') && actions.includes('edit')
}

export function canDeleteAgreementReport(user, kind) {
  if (!canAccess(user, 'agreementReport', 'manage')) return false
  if (user.role === 'super_admin') return true
  const actions = permissionActions(user.permissions, agreementModule(kind))
  return actions.includes('view') && actions.includes('delete')
}
