import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { validateStatus } from '../validators/statusValidator.js'
import { DEFAULT_ROLE_ID } from '../../../src/utils/permissions.js'
import { validateRoleId } from './roleService.js'

const scrypt = promisify(scryptCallback)
const fail = (message, status) => Object.assign(new Error(message), { status })
export const publicEmployee = (row) => ({
  id: row.id, name: row.name, username: row.username, role: row.role,
  roleId: row.role === 'super_admin' ? null : row.role_id ?? DEFAULT_ROLE_ID,
  status: row.status ?? 'enable', createdAt: row.created_at,
})

function sessionEmployee(row) {
  const permissions = typeof row.role_permissions === 'string' ? JSON.parse(row.role_permissions) : row.role_permissions
  return { ...publicEmployee(row), roleName: row.role_name, permissions: permissions ?? {} }
}

const roleJoin = `LEFT JOIN employee_roles r ON r.id = COALESCE(e.role_id, '${DEFAULT_ROLE_ID}') AND e.role <> 'super_admin'`
export function validateAccount(body, { editing = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('Please enter account details.', 400)
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
  if (!name || name.length > 120) throw fail('Name is required (maximum 120 characters).', 400)
  if (!/^[a-z0-9][a-z0-9._@+-]{2,79}$/.test(username)) throw fail('Username must contain 3–80 letters, numbers or . _ @ + -.', 400)
  const keepPassword = editing && (body.password === undefined || body.password === '')
  if (!keepPassword && (typeof body.password !== 'string' || body.password.length < 10 || body.password.length > 128)) throw fail('Password must contain 10-128 characters.', 400)
  return { name, username, password: body.password }
}
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${(await scrypt(password, salt, 64)).toString('hex')}`
}
export async function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':')
  const candidate = await scrypt(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  return candidate.length === expected.length && timingSafeEqual(candidate, expected)
}
const tokenHash = (token) => createHash('sha256').update(token).digest('hex')
export function createAccountService(db) {
  return {
    async changeStatus(id, body) {
      const status = validateStatus(body)
      const connection = await db.getConnection()
      try {
        await connection.beginTransaction()
        const [rows] = await connection.execute('SELECT * FROM employees WHERE id = ? FOR UPDATE', [id])
        if (!rows[0]) throw fail('Employee account not found.', 404)
        if (rows[0].role !== 'employee') throw fail('The Super Admin status cannot be changed.', 403)
        await connection.execute("UPDATE employees SET status = ? WHERE id = ? AND role = 'employee'", [status, id])
        if (status === 'disable') await connection.execute('DELETE FROM employee_sessions WHERE employee_id = ?', [id])
        await connection.commit()
        return publicEmployee({ ...rows[0], status })
      } catch (error) {
        await connection.rollback()
        throw error
      } finally { connection.release() }
    },
    async create(body) {
      const { name, username, password } = validateAccount(body)
      const roleId = body.roleId === undefined ? null : validateRoleId(body.roleId)
      const id = randomUUID()
      const hash = await hashPassword(password)
      try {
        if (roleId) {
          await db.execute("INSERT INTO employees (id, name, username, password_hash, role, role_id) VALUES (?, ?, ?, ?, 'employee', ?)", [id, name, username, hash, roleId])
        } else {
          await db.execute("INSERT INTO employees (id, name, username, password_hash, role) VALUES (?, ?, ?, ?, 'employee')", [id, name, username, hash])
        }
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') throw fail('This username is already in use.', 409)
        if (error.code === 'ER_NO_REFERENCED_ROW_2') throw fail('Employee role not found.', 400)
        throw error
      }
      const [rows] = await db.execute('SELECT * FROM employees WHERE id = ?', [id])
      return publicEmployee(rows[0])
    },
    async list() {
      const [rows] = await db.execute("SELECT id, name, username, role, role_id, status, created_at FROM employees WHERE role IN ('employee', 'super_admin') ORDER BY created_at DESC, id DESC")
      return rows.map(publicEmployee)
    },
    async get(id) {
      const [rows] = await db.execute("SELECT id, name, username, role, role_id, status, created_at FROM employees WHERE id = ? AND role IN ('employee', 'super_admin')", [id])
      if (!rows[0]) throw fail('Employee account not found.', 404)
      return publicEmployee(rows[0])
    },
    async remove(id) {
      // The session foreign key cascades the deletion in the same database operation.
      const [result] = await db.execute("DELETE FROM employees WHERE id = ? AND role = 'employee'", [id])
      if (!result.affectedRows) throw fail('Employee account not found.', 404)
      return null
    },
    async update(id, body, actor) {
      const { name, username, password } = validateAccount(body, { editing: true })
      const hash = password ? await hashPassword(password) : null
      const connection = await db.getConnection()
      try {
        await connection.beginTransaction()
        const [rows] = await connection.execute('SELECT * FROM employees WHERE id = ? FOR UPDATE', [id])
        if (!rows[0]) throw fail('Employee account not found.', 404)
        const row = rows[0]
        if (row.role !== 'employee') {
          if (row.role !== 'super_admin' || actor?.role !== 'super_admin' || actor.id !== id) throw fail('You can only edit your own Super Admin account.', 403)
          if (username !== row.username) throw fail('The Super Admin username cannot be changed here.', 400)
          if (hash && (typeof body.currentPassword !== 'string' || body.currentPassword.length > 128 || !await verifyPassword(body.currentPassword, row.password_hash))) throw fail('Current password is incorrect.', 400)
        }
        if (row.role === 'super_admin' && body.roleId !== undefined) throw fail('The Super Admin role cannot be changed.', 403)
        const roleId = body.roleId === undefined ? undefined : validateRoleId(body.roleId)
        await connection.execute(`UPDATE employees SET name = ?, username = ?${hash ? ', password_hash = ?' : ''}${roleId ? ', role_id = ?' : ''} WHERE id = ? AND role = ?`,
          [name, username, ...(hash ? [hash] : []), ...(roleId ? [roleId] : []), id, row.role])
        if (hash) await connection.execute('DELETE FROM employee_sessions WHERE employee_id = ?', [id])
        await connection.commit()
        return publicEmployee({ ...row, name, username, role_id: roleId ?? row.role_id })
      } catch (error) {
        await connection.rollback()
        if (error.code === 'ER_DUP_ENTRY') throw fail('This username is already in use.', 409)
        if (error.code === 'ER_NO_REFERENCED_ROW_2') throw fail('Employee role not found.', 400)
        throw error
      } finally { connection.release() }
    },
    async login(body) {
      if (typeof body?.username !== 'string' || typeof body?.password !== 'string' || body.password.length > 128) throw fail('Invalid username or password.', 401)
      const [rows] = await db.execute('SELECT * FROM employees WHERE username = ?', [body.username.trim().toLowerCase()])
      // Perform the same expensive hash even when the username does not exist.
      const valid = await verifyPassword(body.password, rows[0]?.password_hash || `${'0'.repeat(32)}:${'0'.repeat(128)}`)
      if (!rows[0] || !valid || rows[0].status === 'disable') throw fail('Invalid username or password.', 401)
      const row = rows[0]
      const [roles] = row.role === 'super_admin' ? [[]] : await db.execute(
        'SELECT name AS role_name, permissions AS role_permissions FROM employee_roles WHERE id = ?', [row.role_id ?? DEFAULT_ROLE_ID])
      const token = randomBytes(32).toString('hex')
      const days = body.remember === true ? 30 : 1
      await db.execute('DELETE FROM employee_sessions WHERE expires_at <= CURRENT_TIMESTAMP(3)')
      await db.execute('INSERT INTO employee_sessions (token_hash, employee_id, expires_at) VALUES (?, ?, ?)', [tokenHash(token), rows[0].id, new Date(Date.now() + days * 86400000)])
      return { user: sessionEmployee({ ...row, ...roles[0] }), token, maxAge: days * 86400 }
    },
    async authenticate(req) {
      const token = /(?:^|;\s*)rental_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1]
      if (!token) throw fail('Please sign in.', 401)
      const [rows] = await db.execute(`SELECT e.id, e.name, e.username, e.role, e.role_id, e.status, e.created_at,
        r.name AS role_name, r.permissions AS role_permissions FROM employee_sessions s JOIN employees e ON e.id = s.employee_id
        ${roleJoin} WHERE s.token_hash = ? AND s.expires_at > CURRENT_TIMESTAMP(3)`, [tokenHash(token)])
      if (!rows[0] || rows[0].status === 'disable') throw fail('Please sign in.', 401)
      return sessionEmployee(rows[0])
    },
    async logout(req) {
      const token = /(?:^|;\s*)rental_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1]
      if (token) await db.execute('DELETE FROM employee_sessions WHERE token_hash = ?', [tokenHash(token)])
    },
  }
}
