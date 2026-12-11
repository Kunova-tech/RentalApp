import { randomUUID } from 'node:crypto'
import { CRUD_ACTIONS, CRUD_MODULES, DEFAULT_ROLE_ID, PERMISSION_LEVELS, PERMISSION_MODULES, PROCESS_DEBUG_MODULES, VIEW_ONLY_MODULES } from '../../../src/utils/permissions.js'

const fail = (message, status) => Object.assign(new Error(message), { status })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const reserved = new Set(['employee', 'super admin', 'super_admin', 'superadmin'])

export function validateRoleId(value) {
  if (value === DEFAULT_ROLE_ID || (typeof value === 'string' && uuid.test(value))) return value.toLowerCase()
  throw fail('Invalid employee role.', 400)
}

const publicRole = ({ id, name, permissions, version }) => ({
  id, name, permissions: typeof permissions === 'string' ? JSON.parse(permissions) : permissions, version,
})

function validPermission(module, value) {
  if (VIEW_ONLY_MODULES.includes(module)) return value === 'none' || value === 'view'
  if (module !== 'agreement' && !Object.hasOwn(PERMISSION_MODULES, module)) return false
  if (!Array.isArray(value)) return PERMISSION_LEVELS.includes(value)
  return CRUD_MODULES.includes(module) && new Set(value).size === value.length &&
    value.every((action) => CRUD_ACTIONS.includes(action)) && (!value.length || value.includes('view')) &&
    (!value.includes('delete') || value.includes('edit'))
}

function validateRole(body, id, processDebug) {
  const name = id === DEFAULT_ROLE_ID ? 'Employee' : typeof body?.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > 80) throw fail('Role name is required (maximum 80 characters).', 400)
  if (id !== DEFAULT_ROLE_ID && reserved.has(name.toLowerCase())) throw fail('This role name is reserved.', 400)
  const permissions = body?.permissions
  if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions) ||
      Object.entries(permissions).some(([key, value]) => !validPermission(key, value))) {
    throw fail('Invalid role permissions.', 400)
  }
  if (!processDebug && PROCESS_DEBUG_MODULES.some((module) => Object.hasOwn(permissions, module))) {
    throw fail('Process and Process Report permissions are available only in debug mode.', 403)
  }
  return { name, permissions }
}

export function createRoleService(db, processDebug = false) {
  return {
    async list() {
      const [rows] = await db.execute('SELECT id, name, permissions, version FROM employee_roles ORDER BY name')
      return rows.map((row) => {
        const role = publicRole(row)
        if (processDebug) return role
        const permissions = { ...role.permissions }
        for (const module of PROCESS_DEBUG_MODULES) delete permissions[module]
        return { ...role, permissions }
      })
    },
    async create(body) {
      const id = randomUUID()
      const { name, permissions } = validateRole(body, id, processDebug)
      try {
        await db.execute('INSERT INTO employee_roles (id, name, permissions) VALUES (?, ?, ?)',
          [id, name, JSON.stringify(permissions)])
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') throw fail('This role name is already in use.', 409)
        throw error
      }
      return { id, name, permissions, version: 1 }
    },
    async update(id, body) {
      const { name, permissions } = validateRole(body, id, processDebug)
      const { version } = body
      if (!Number.isInteger(version) || version < 1) throw fail('Invalid role version.', 400)
      try {
        const replacement = processDebug ? '?' : `JSON_MERGE_PATCH(?, JSON_OBJECT(
          'process', JSON_EXTRACT(permissions, '$.process'),
          'processReport', JSON_EXTRACT(permissions, '$.processReport')))`
        const [result] = await db.execute(`UPDATE employee_roles SET name = ?, permissions = ${replacement}, version = version + 1
          WHERE id = ? AND version = ?`, [name, JSON.stringify(permissions), id, version])
        if (!result.affectedRows) {
          const [rows] = await db.execute('SELECT id FROM employee_roles WHERE id = ?', [id])
          if (!rows.length) throw fail('Role not found.', 404)
          throw fail('This role was changed. Reload it before saving again.', 412)
        }
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') throw fail('This role name is already in use.', 409)
        throw error
      }
      return { id, name, permissions, version: version + 1 }
    },
  }
}
