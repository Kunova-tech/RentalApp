export const DEFAULT_ROLE_ID = 'employee'
export const PERMISSION_MODULES = {
  company: 'nav.customer',
  machine: 'nav.machine',
  process: 'nav.process',
  agreement: 'nav.agreement',
  processReport: 'nav.processReport',
  agreementReport: 'nav.agreementReport',
}
export const DEFAULT_PERMISSIONS = Object.fromEntries(Object.keys(PERMISSION_MODULES).map((module) => [module, 'manage']))
export const PERMISSION_LEVELS = ['none', 'view', 'manage']

export function canAccess(user, module, level = 'view') {
  if (user?.role === 'super_admin') return true
  if (!user || module === 'employee') return false
  const access = user.permissions?.[module]
  return access === 'manage' || (level === 'view' && access === 'view')
}
