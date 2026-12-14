import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { createAccountService, hashPassword, verifyPassword, validateAccount } from '../src/services/accountService.js'
import { initializeEmployeeSchema } from '../src/database/employeeSchema.js'
import { initializeRoleSchema } from '../src/database/roleSchema.js'
import { DEFAULT_PERMISSIONS } from '../../src/utils/permissions.js'

const employee = { id: '00000000-0000-4000-8000-000000000001', name: 'Employee', username: 'staff', role: 'employee' }
const cookie = `rental_session=${'a'.repeat(64)}`
function requestWith(db) {
  const app = createApp(db)
  return (path, method = 'GET', body, session = cookie) => new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(req, { url: path, method, headers: { cookie: session, ...(body === undefined ? {} : { 'content-type': 'application/json' }) } })
    const headers = {}
    let status
    app.emit('request', req, {
      setHeader(name, value) { headers[name] = value },
      writeHead(code) { status = code },
      end(data) { resolve({ status, headers, body: data ? JSON.parse(data) : null }) },
    })
  })
}

test('passwords use salted hashes and reject the wrong password', async () => {
  const first = await hashPassword('test-password')
  const second = await hashPassword('test-password')
  assert.notEqual(first, second)
  assert.ok(await verifyPassword('test-password', first))
  assert.equal(await verifyPassword('wrong', first), false)
  assert.throws(() => validateAccount({ name: 'Staff', username: 'staff', password: 'short' }), { status: 400 })
})

test('anonymous users cannot access business data or create accounts; employees cannot manage accounts', async () => {
  const db = { execute: async (sql) => {
    assert.match(sql, /FROM employee_sessions/)
    return [[employee]]
  } }
  const request = requestWith(db)
  assert.equal((await request('/api/customers', 'GET', undefined, '')).status, 401)
  assert.equal((await request('/api/employees', 'POST', {}, '')).status, 401)
  assert.equal((await request('/api/employees')).status, 403)
  assert.equal((await request('/api/employees', 'POST', {})).status, 403)
  assert.equal((await request('/api/auth/setup', 'GET', undefined, '')).status, 401)
  assert.equal((await request('/api/auth/setup', 'POST', {}, '')).status, 401)
})

test('Employee Accounts View permits reading accounts and role names only', async () => {
  const assignedRole = { id: '00000000-0000-4000-8000-000000000002', name: 'Viewer', permissions: { employee: 'view' }, version: 1 }
  const request = requestWith({ async execute(sql) {
    if (sql.includes('FROM employee_sessions')) {
      return [[{ ...employee, role_id: assignedRole.id, role_permissions: assignedRole.permissions }]]
    }
    if (sql.includes('FROM employee_roles')) return [[assignedRole]]
    if (sql.startsWith('SELECT') && sql.includes('FROM employees')) return [[employee]]
    assert.fail(`Unexpected SQL: ${sql}`)
  } })
  const path = `/api/employees/${employee.id}`
  assert.equal((await request('/api/employees')).status, 200)
  assert.equal((await request(path)).body.data.username, employee.username)
  assert.deepEqual((await request('/api/roles')).body.data, [{ id: assignedRole.id, name: assignedRole.name }])
  for (const [url, method] of [
    ['/api/employees', 'POST'], [path, 'PUT'], [path, 'DELETE'], [`${path}/status`, 'PATCH'],
    ['/api/roles', 'POST'], [`/api/roles/${assignedRole.id}`, 'PUT'],
  ]) {
    assert.equal((await request(url, method, {})).status, 403)
  }
})

test('Super Admin creates only employee accounts even when a privileged role is submitted', async () => {
  let saved
  const request = requestWith({ execute: async (sql, params) => {
    if (sql.includes('FROM employee_sessions')) return [[{ ...employee, role: 'super_admin' }]]
    if (sql.startsWith('INSERT INTO employees')) {
      assert.match(sql, /'employee'\)$/)
      assert.equal(params[2], 'new.staff')
      assert.ok(await verifyPassword('staff-password', params[3]))
      saved = { ...employee, id: params[0], username: params[2], password_hash: params[3] }
      return [{ affectedRows: 1 }]
    }
    assert.match(sql, /SELECT \* FROM employees WHERE id/)
    return [[saved]]
  } })
  const result = await request('/api/employees', 'POST', { name: 'Employee', username: 'New.Staff', password: 'staff-password', role: 'super_admin' })
  assert.equal(result.status, 201)
  assert.equal(result.body.data.role, 'employee')
  assert.equal(result.body.data.password_hash, undefined)
})

test('login issues an HttpOnly session and logout revokes its stored hash', async () => {
  const hash = await hashPassword('test-password')
  let storedHash
  let loggedOut = false
  const request = requestWith({ execute: async (sql, params) => {
    if (sql.startsWith('SELECT * FROM employees WHERE username')) return [[{ ...employee, role: 'super_admin', password_hash: hash }]]
    if (sql.startsWith('INSERT INTO employee_sessions')) { storedHash = params[0]; return [{ affectedRows: 1 }] }
    if (sql.startsWith('DELETE FROM employee_sessions WHERE token_hash')) { assert.equal(params[0], storedHash); loggedOut = true }
    if (sql.includes('FROM employee_sessions s JOIN employees')) return [loggedOut ? [] : [employee]]
    return [[]]
  } })
  const result = await request('/api/auth/login', 'POST', { username: 'superadmin', password: 'test-password', remember: true }, '')
  assert.equal(result.status, 200)
  assert.match(result.headers['Set-Cookie'], /HttpOnly; SameSite=Strict; Max-Age=2592000/)
  const session = result.headers['Set-Cookie'].split(';')[0]
  assert.notEqual(session.split('=')[1], storedHash)
  assert.equal(result.body.data.password_hash, undefined)
  assert.equal((await request('/api/auth/me', 'GET', undefined, session)).body.data.id, employee.id)
  assert.equal((await request('/api/auth/logout', 'POST', {}, session)).status, 200)
  assert.ok(loggedOut)
  assert.equal((await request('/api/auth/me', 'GET', undefined, session)).status, 401)
  assert.equal((await request('/api/auth/login', 'POST', { username: 'superadmin', password: 'wrong' }, '')).status, 401)
})

test('expired sessions fail closed and duplicate usernames report a conflict', async () => {
  const request = requestWith({ execute: async () => [[]] })
  assert.equal((await request('/api/auth/me')).status, 401)
  const service = createAccountService({ execute: async () => { throw Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' }) } })
  await assert.rejects(service.create({ name: 'Employee', username: 'staff', password: 'staff-password' }), { status: 409 })
})

test('Super Admin is provisioned only from operator configuration and never overwrites an existing account', async () => {
  const hash = await hashPassword('test-password')
  let exists = false
  let inserts = 0
  const db = { execute: async (sql, params) => {
    if (sql.startsWith('SHOW COLUMNS')) return [[{ Type: "enum('super_admin','employee')" }]]
    if (sql.startsWith('SELECT id, role')) return [exists ? [{ ...employee, role: 'super_admin' }] : []]
    if (sql.startsWith('INSERT INTO employees')) {
      assert.equal(params[2], 'superadmin')
      assert.equal(params[3], hash)
      inserts += 1
      exists = true
    }
    return [[]]
  } }
  const env = { SUPER_ADMIN_USERNAME: 'superadmin', SUPER_ADMIN_PASSWORD_HASH: hash }
  await initializeEmployeeSchema(db, env)
  await initializeEmployeeSchema(db, env)
  assert.equal(inserts, 1)
})

test('Super Admin can edit employees without changing their password or role', async () => {
  const queries = []
  let committed = false
  let released = false
  const connection = {
    beginTransaction: async () => {},
    commit: async () => { committed = true },
    rollback: async () => assert.fail('Unexpected rollback'),
    release: () => { released = true },
    execute: async (sql, params) => {
      queries.push(sql)
      if (sql.startsWith('SELECT')) return [[{ ...employee, password_hash: 'unchanged' }]]
      assert.deepEqual(params, ['Updated', 'updated.staff', employee.id, 'employee'])
      return [{ affectedRows: 1 }]
    },
  }
  const request = requestWith({
    execute: async () => [[{ ...employee, role: 'super_admin' }]],
    getConnection: async () => connection,
  })
  const result = await request(`/api/employees/${employee.id}`, 'PUT', { name: ' Updated ', username: 'Updated.Staff', password: '', role: 'super_admin' })
  assert.equal(result.status, 200)
  assert.equal(result.body.data.name, 'Updated')
  assert.equal(result.body.data.username, 'updated.staff')
  assert.equal(result.body.data.role, 'employee')
  assert.equal(result.body.data.password_hash, undefined)
  assert.ok(queries.every((sql) => !sql.includes('password_hash') && !sql.startsWith('DELETE')))
  assert.ok(committed && released)
})

test('password reset hashes the new password and revokes employee sessions in the same transaction', async () => {
  const order = []
  const connection = {
    beginTransaction: async () => { order.push('begin') },
    commit: async () => { order.push('commit') },
    rollback: async () => assert.fail('Unexpected rollback'),
    release: () => { order.push('release') },
    execute: async (sql, params) => {
      if (sql.startsWith('SELECT')) return [[employee]]
      if (sql.startsWith('UPDATE')) {
        assert.ok(await verifyPassword('replacement-password', params[2]))
        order.push('update')
      } else {
        assert.equal(sql, 'DELETE FROM employee_sessions WHERE employee_id = ?')
        assert.deepEqual(params, [employee.id])
        order.push('revoke')
      }
      return [{ affectedRows: 1 }]
    },
  }
  await createAccountService({ getConnection: async () => connection }).update(employee.id, { name: employee.name, username: employee.username, password: 'replacement-password' })
  assert.deepEqual(order, ['begin', 'update', 'revoke', 'commit', 'release'])
})

test('employee edits enforce authorization, UUID validation, and optional password validation', async () => {
  const request = requestWith({ execute: async () => [[employee]] })
  assert.equal((await request(`/api/employees/${employee.id}`, 'PUT', {})).status, 403)
  assert.equal((await request(`/api/employees/${employee.id}`, 'PUT', {}, '')).status, 401)
  const admin = requestWith({ execute: async () => [[{ ...employee, role: 'super_admin' }]] })
  assert.equal((await admin('/api/employees/invalid', 'PUT', {})).status, 400)
  assert.equal((await admin(`/api/employees/${employee.id}`, 'PATCH')).status, 405)
  for (const password of [null, 123, 'short']) {
    assert.equal((await admin(`/api/employees/${employee.id}`, 'PUT', { name: 'Staff', username: 'staff', password })).status, 400)
  }
  assert.doesNotThrow(() => validateAccount({ name: 'Staff', username: 'staff' }, { editing: true }))
})

test('missing employees, Super Admin targets, and duplicate usernames roll back without session changes', async () => {
  for (const conflict of [false, true]) {
    const order = []
    const connection = {
      beginTransaction: async () => {},
      commit: async () => assert.fail('Must not commit'),
      rollback: async () => { order.push('rollback') },
      release: () => { order.push('release') },
      execute: async (sql) => {
        if (sql.startsWith('SELECT')) {
          assert.match(sql, /WHERE id = \? FOR UPDATE/)
          return [conflict ? [employee] : []]
        }
        assert.match(sql, /^UPDATE/)
        throw Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' })
      },
    }
    await assert.rejects(createAccountService({ getConnection: async () => connection }).update(employee.id, { name: 'New', username: 'new.staff' }), { status: conflict ? 409 : 404 })
    assert.deepEqual(order, ['rollback', 'release'])
  }
})

test('Super Admin views employee details without password hashes and deletes only employee accounts', async () => {
  let deleted = false
  const request = requestWith({ execute: async (sql, params) => {
    if (sql.includes('FROM employee_sessions')) return [[{ ...employee, role: 'super_admin' }]]
    assert.deepEqual(params, [employee.id])
    assert.match(sql, /WHERE id = \? AND role/)
    if (sql.startsWith('SELECT')) return [deleted ? [] : [{ ...employee, password_hash: 'private' }]]
    assert.equal(sql, "DELETE FROM employees WHERE id = ? AND role = 'employee'")
    const affectedRows = deleted ? 0 : 1
    deleted = true
    return [{ affectedRows }]
  } })
  const viewed = await request(`/api/employees/${employee.id}`)
  assert.equal(viewed.status, 200)
  assert.equal(viewed.body.data.username, employee.username)
  assert.equal(viewed.body.data.password_hash, undefined)
  assert.equal((await request(`/api/employees/${employee.id}`, 'DELETE')).status, 200)
  assert.equal((await request(`/api/employees/${employee.id}`)).status, 404)
  assert.equal((await request(`/api/employees/${employee.id}`, 'DELETE')).status, 404)
})

test('employee view and delete reject anonymous users, ordinary employees and malformed IDs', async () => {
  const request = requestWith({ execute: async () => [[employee]] })
  for (const method of ['GET', 'DELETE']) {
    assert.equal((await request(`/api/employees/${employee.id}`, method, undefined, '')).status, 401)
    assert.equal((await request(`/api/employees/${employee.id}`, method)).status, 403)
    const admin = requestWith({ execute: async () => [[{ ...employee, role: 'super_admin' }]] })
    assert.equal((await admin('/api/employees/invalid', method)).status, 400)
  }
})

test('employee session schema cascades account deletion to immediately revoke all sessions', async () => {
  const queries = []
  await initializeEmployeeSchema({ execute: async (sql) => {
    queries.push(sql)
    return [[]]
  } }, {})
  assert.ok(queries.some((sql) => /FOREIGN KEY \(employee_id\) REFERENCES employees\(id\) ON DELETE CASCADE/.test(sql)))
})

test('employee listing and details include Super Admin with the correct role', async () => {
  const admin = { ...employee, role: 'super_admin', username: 'superadmin' }
  const request = requestWith({ execute: async (sql) => {
    if (sql.includes('FROM employee_sessions')) return [[admin]]
    assert.match(sql, /role IN \('employee', 'super_admin'\)/)
    return [[admin]]
  } })
  assert.equal((await request('/api/employees')).body.data[0].role, 'super_admin')
  assert.equal((await request(`/api/employees/${admin.id}`)).body.data.role, 'super_admin')
})

test('Super Admin password change requires the current password, preserves role and revokes sessions', async () => {
  const admin = { ...employee, role: 'super_admin', username: 'superadmin', password_hash: await hashPassword('old-password') }
  for (const scenario of ['success', 'wrong-password', 'other-admin']) {
    const actions = []
    const request = requestWith({
      execute: async () => [[{ ...admin, id: scenario === 'other-admin' ? '00000000-0000-4000-8000-000000000002' : admin.id }]],
      getConnection: async () => ({
        beginTransaction: async () => {},
        rollback: async () => { actions.push('rollback') },
        commit: async () => { actions.push('commit') },
        release: () => {},
        execute: async (sql, params) => {
          if (sql.startsWith('SELECT')) return [[admin]]
          if (sql.startsWith('UPDATE')) {
            assert.equal(params.at(-1), 'super_admin')
            assert.ok(await verifyPassword('new-password', params[2]))
            actions.push('update')
          } else {
            assert.equal(sql, 'DELETE FROM employee_sessions WHERE employee_id = ?')
            actions.push('revoke')
          }
          return [{ affectedRows: 1 }]
        },
      }),
    })
    const result = await request(`/api/employees/${admin.id}`, 'PUT', { name: admin.name, username: admin.username, password: 'new-password', currentPassword: scenario === 'wrong-password' ? 'wrong-password' : 'old-password' })
    assert.equal(result.status, scenario === 'success' ? 200 : scenario === 'wrong-password' ? 400 : 403)
    assert.deepEqual(actions, scenario === 'success' ? ['update', 'revoke', 'commit'] : ['rollback'])
    if (scenario === 'success') assert.equal(result.body.data.role, 'super_admin')
  }
})

test('Super Admin cannot be deleted through employee management', async () => {
  const request = requestWith({ execute: async (sql) => {
    if (sql.includes('FROM employee_sessions')) return [[{ ...employee, role: 'super_admin' }]]
    assert.equal(sql, "DELETE FROM employees WHERE id = ? AND role = 'employee'")
    return [{ affectedRows: 0 }]
  } })
  assert.equal((await request(`/api/employees/${employee.id}`, 'DELETE')).status, 404)
})

test('Super Admin can persist employee status and disabling atomically revokes sessions', async () => {
  let saved = { ...employee, status: 'enable' }
  const events = []
  const request = requestWith({
    execute: async (sql) => sql.includes('FROM employee_sessions') ? [[{ ...employee, role: 'super_admin' }]] : [[saved]],
    getConnection: async () => ({
      beginTransaction: async () => events.push('begin'), commit: async () => events.push('commit'),
      rollback: async () => assert.fail('Unexpected rollback'), release: () => events.push('release'),
      execute: async (sql, params) => {
        if (sql.startsWith('SELECT')) { assert.match(sql, /FOR UPDATE$/); return [[saved]] }
        if (sql.startsWith('UPDATE')) {
          assert.equal(sql, "UPDATE employees SET status = ? WHERE id = ? AND role = 'employee'")
          assert.equal(params[1], employee.id)
          saved = { ...saved, status: params[0] }; events.push('update')
        } else {
          assert.equal(sql, 'DELETE FROM employee_sessions WHERE employee_id = ?')
          assert.deepEqual(params, [employee.id]); events.push('revoke')
        }
        return [{ affectedRows: 1 }]
      },
    }),
  })
  const path = `/api/employees/${employee.id}`
  const result = await request(`${path}/status`, 'PATCH', { status: 'disable' })
  assert.equal(result.status, 200)
  assert.equal(result.body.data.status, 'disable')
  assert.equal((await request('/api/employees')).body.data[0].status, 'disable')
  assert.equal((await request(path)).body.data.status, 'disable')
  assert.equal((await request(`${path}/status`, 'PATCH', { status: 'enable' })).body.data.status, 'enable')
  assert.deepEqual(events, ['begin', 'update', 'revoke', 'commit', 'release', 'begin', 'update', 'commit', 'release'])
})

test('employee status requires Super Admin authorization, a valid UUID and a valid status', async () => {
  const request = requestWith({ execute: async () => [[employee]] })
  const path = `/api/employees/${employee.id}/status`
  assert.equal((await request(path, 'PATCH', { status: 'disable' }, '')).status, 401)
  assert.equal((await request(path, 'PATCH', { status: 'disable' })).status, 403)
  const admin = requestWith({ execute: async () => [[{ ...employee, role: 'super_admin' }]] })
  assert.equal((await admin('/api/employees/invalid/status', 'PATCH', { status: 'disable' })).status, 400)
  assert.equal((await admin(path, 'GET')).status, 405)
  for (const body of [null, {}, { status: false }, { status: 'invalid' }]) {
    assert.equal((await admin(path, 'PATCH', body)).status, 400)
  }
})

test('missing employees and Super Admin status changes roll back without changing accounts or sessions', async () => {
  for (const row of [null, { ...employee, role: 'super_admin' }]) {
    const events = []
    const service = createAccountService({ getConnection: async () => ({
      beginTransaction: async () => {}, commit: async () => assert.fail('Must not commit'),
      rollback: async () => events.push('rollback'), release: () => events.push('release'),
      execute: async (sql) => { assert.match(sql, /^SELECT/); return [row ? [row] : []] },
    }) })
    await assert.rejects(service.changeStatus(employee.id, { status: 'disable' }), { status: row ? 403 : 404 })
    assert.deepEqual(events, ['rollback', 'release'])
  }
})

test('disabled employees cannot sign in or use existing sessions', async () => {
  const disabled = { ...employee, status: 'disable', password_hash: await hashPassword('test-password') }
  const service = createAccountService({ execute: async (sql) => {
    assert.match(sql, /^SELECT/)
    return [[disabled]]
  } })
  await assert.rejects(service.login({ username: 'staff', password: 'test-password' }), { status: 401 })
  await assert.rejects(service.authenticate({ headers: { cookie } }), { status: 401 })
})

test('employee status migration runs once and defaults existing accounts to enable', async () => {
  let migrated = false
  const alterations = []
  const db = { async execute(sql) {
    if (sql === "SHOW COLUMNS FROM employees LIKE 'status'") return [migrated ? [{ Field: 'status' }] : []]
    if (sql === "SHOW COLUMNS FROM employees LIKE 'role'") return [[{ Type: "enum('super_admin','employee')" }]]
    if (sql.startsWith('ALTER TABLE')) { alterations.push(sql); migrated = true }
    return [[]]
  } }
  await initializeEmployeeSchema(db, {})
  await initializeEmployeeSchema(db, {})
  assert.deepEqual(alterations, ["ALTER TABLE employees ADD COLUMN status ENUM('enable', 'disable') NOT NULL DEFAULT 'enable'"])
})

test('role migration adds a nullable assignment and retains configured default permissions on restart', async () => {
  let migrated = false
  let defaultPermissions
  let alterations = 0
  const db = { async execute(sql, params) {
    if (sql.startsWith('INSERT IGNORE')) defaultPermissions ??= JSON.parse(params[2])
    if (sql.startsWith('SHOW COLUMNS')) return [migrated ? [{ Field: 'role_id' }] : []]
    if (sql.startsWith('ALTER TABLE')) {
      assert.match(sql, /role_id VARCHAR\(36\).* NULL,/)
      assert.match(sql, /FOREIGN KEY \(role_id\) REFERENCES employee_roles\(id\)/)
      migrated = true
      alterations += 1
    }
    return [[]]
  } }
  await initializeRoleSchema(db)
  assert.deepEqual(defaultPermissions, DEFAULT_PERMISSIONS)
  defaultPermissions.company = 'view'
  await initializeRoleSchema(db)
  assert.equal(alterations, 1)
  assert.equal(defaultPermissions.company, 'view')
})

test('only Super Admin can create and update roles, with validation and stale-write protection', async () => {
  const adminCookie = `rental_session=${'b'.repeat(64)}`
  let actor = employee
  let role
  const request = requestWith({ async execute(sql, params) {
    if (sql.includes('FROM employee_sessions')) return [[actor]]
    if (sql.startsWith('INSERT INTO employee_roles')) {
      role = { id: params[0], name: params[1], permissions: JSON.parse(params[2]), version: 1 }
      return [{ affectedRows: 1 }]
    }
    if (sql.startsWith('UPDATE employee_roles')) {
      if (params[3] !== role.version) return [{ affectedRows: 0 }]
      role = { id: params[2], name: params[0], permissions: JSON.parse(params[1]), version: role.version + 1 }
      return [{ affectedRows: 1 }]
    }
    assert.match(sql, /^SELECT id/)
    return [[role]]
  } })
  const body = { name: 'Workshop', permissions: { machine: 'view', employee: 'view' } }
  assert.equal((await request('/api/roles', 'GET', undefined, '')).status, 401)
  assert.equal((await request('/api/roles', 'GET')).status, 403)
  assert.equal((await request('/api/roles', 'POST', body)).status, 403)
  actor = { ...employee, role: 'super_admin' }
  assert.equal((await request('/api/roles', 'POST', { ...body, permissions: { employee: 'manage' } }, adminCookie)).status, 400)
  assert.equal((await request('/api/roles', 'POST', { ...body, permissions: { rentalAgreement: ['create'] } }, adminCookie)).status, 400)
  assert.equal((await request('/api/roles', 'POST', { ...body, permissions: { company: ['edit'] } }, adminCookie)).status, 400)
  assert.equal((await request('/api/roles', 'POST', { ...body, permissions: { company: ['view', 'delete'] } }, adminCookie)).status, 400)
  assert.equal((await request('/api/roles', 'POST', { ...body, name: 'Super Admin' }, adminCookie)).status, 400)
  const created = await request('/api/roles', 'POST', body, adminCookie)
  assert.equal(created.status, 201)
  const path = `/api/roles/${created.body.data.id}`
  assert.deepEqual((await request('/api/roles', 'GET', undefined, adminCookie)).body.data, [role])
  const processGrant = { ...body, permissions: { ...body.permissions, process: 'manage' } }
  assert.equal((await request('/api/roles', 'POST', processGrant, adminCookie)).status, 403)
  assert.equal((await request(path, 'PUT', { ...processGrant, version: 1 }, adminCookie)).status, 403)
  const reportGrant = { ...body, permissions: { ...body.permissions, processReport: 'view' } }
  assert.equal((await request('/api/roles', 'POST', reportGrant, adminCookie)).status, 403)
  assert.equal((await request(path, 'PUT', { ...reportGrant, version: 1 }, adminCookie)).status, 403)
  role.permissions.process = 'manage'
  role.permissions.processReport = 'view'
  const visiblePermissions = (await request('/api/roles', 'GET', undefined, adminCookie)).body.data[0].permissions
  assert.equal(Object.hasOwn(visiblePermissions, 'process'), false)
  assert.equal(Object.hasOwn(visiblePermissions, 'processReport'), false)
  const updated = await request(path, 'PUT', { ...body, permissions: { company: ['view', 'edit'], machine: ['view', 'create'], rentalAgreement: ['view', 'create'], returnAgreement: [] }, version: 1 }, adminCookie)
  assert.equal(updated.body.data.version, 2)
  assert.deepEqual(updated.body.data.permissions.company, ['view', 'edit'])
  assert.deepEqual(updated.body.data.permissions.machine, ['view', 'create'])
  assert.deepEqual(updated.body.data.permissions.rentalAgreement, ['view', 'create'])
  assert.equal((await request(path, 'PUT', { ...body, version: 1 }, adminCookie)).status, 412)
  assert.equal((await request('/api/roles/super_admin', 'PUT', { ...body, version: 1 }, adminCookie)).status, 400)
})

test('Company and Machine permissions independently authorize create, edit, delete and undo', async () => {
  const roleId = '00000000-0000-4000-8000-000000000002'
  let permissions
  const request = requestWith({ async execute(sql) {
    if (sql.includes('FROM employee_sessions')) {
      return [[{ ...employee, role_id: roleId, role_name: 'Operator', role_permissions: JSON.stringify(permissions) }]]
    }
    if (sql.endsWith('FROM machines WHERE id = ? AND deleted_at IS NULL')) return [[]]
    assert.match(sql, /^UPDATE (?:customers|machines) SET deleted_at/)
    return [{ affectedRows: 0 }]
  } })
  for (const [module, resource, id] of [['company', 'customers', roleId], ['machine', 'machines', '1']]) {
    const path = `/api/${resource}`
    const record = `${path}/${id}`
    permissions = { [module]: ['view', 'create'] }
    assert.equal((await request(path, 'POST', {})).status, 400)
    assert.equal((await request(record, 'PUT', {})).status, 403)
    assert.equal((await request(record, 'DELETE')).status, 403)
    assert.equal((await request(`${record}/restore`, 'POST')).status, 403)
    if (module === 'machine') {
      assert.equal((await request('/api/machine-options', 'POST', {})).status, 400)
      assert.equal((await request('/api/machine-options', 'DELETE', {})).status, 403)
    }

    permissions = { [module]: ['view', 'edit'] }
    assert.equal((await request(path, 'POST', {})).status, 403)
    assert.equal((await request(record, 'PUT', {})).status, 400)
    assert.equal((await request(`${record}/${module === 'machine' ? 'availability' : 'status'}`, 'PATCH', {})).status, 400)
    assert.equal((await request(record, 'DELETE')).status, 403)

    permissions = { [module]: ['view', 'delete'] }
    assert.equal((await request(record, 'DELETE')).status, 403)
    assert.equal((await request(`${record}/restore`, 'POST')).status, 403)

    permissions = { [module]: ['view', 'edit', 'delete'] }
    assert.equal((await request(path, 'POST', {})).status, 403)
    assert.equal((await request(record, 'DELETE')).status, 404)
    assert.equal((await request(`${record}/restore`, 'POST')).status, 404)
    if (module === 'machine') assert.equal((await request('/api/machine-options', 'DELETE', {})).status, 400)
  }
})

test('current role permissions govern existing sessions and block writes through linked resources', async () => {
  const roleId = '00000000-0000-4000-8000-000000000002'
  let permissions = { company: 'view', agreement: 'manage', processReport: 'manage', agreementReport: 'manage', process: 'view' }
  const request = requestWith({ async execute(sql) {
    if (sql.includes('FROM employee_sessions')) {
      assert.match(sql, /LEFT JOIN employee_roles r ON r.id = COALESCE/)
      return [[{ ...employee, role_id: roleId, role_name: 'Coordinator', role_permissions: JSON.stringify(permissions) }]]
    }
    if (sql.startsWith('SELECT * FROM customers')) return [[]]
    assert.fail(`Unexpected authorized query: ${sql}`)
  } })
  const user = await request('/api/auth/me')
  assert.equal(user.body.data.roleId, roleId)
  assert.deepEqual(user.body.data.permissions, permissions)
  assert.equal((await request('/api/customers')).status, 200)
  assert.equal((await request('/api/customers', 'POST', {})).status, 403)
  assert.equal((await request('/api/machines')).status, 403)
  assert.equal((await request(`/api/reports/${roleId}`, 'DELETE')).status, 403)
  assert.equal((await request('/api/processes', 'POST', {})).status, 403)
  assert.equal((await request('/api/processes/batch', 'POST', {})).status, 403)
  const rental = { kind: 'rental', processCompanyId: roleId, snapshot: {
    values: { no: '00001' }, header: {}, template: [], machines: [], items: [{ rate: '50' }],
  } }
  assert.equal((await request(`/api/agreements/${roleId}`, 'PUT', rental)).status, 400)
  permissions = { process: 'view', agreementReport: 'manage' }
  assert.equal((await request('/api/customers')).status, 403)
  assert.equal((await request(`/api/processes/${roleId}/agreements`)).status, 403)
  assert.equal((await request(`/api/agreement-reports/${roleId}`, 'DELETE')).status, 403)
})

test('roles can be assigned to staff and cannot replace Super Admin access', async () => {
  const roleId = '00000000-0000-4000-8000-000000000002'
  const admin = { ...employee, role: 'super_admin' }
  let target = { ...employee }
  const service = createAccountService({
    async execute(sql, params) {
      if (sql.startsWith('INSERT')) {
        assert.equal(params[4], roleId)
        target = { ...target, id: params[0], role_id: params[4] }
        return [{ affectedRows: 1 }]
      }
      return [[target]]
    },
    async getConnection() {
      return {
        beginTransaction: async () => {}, rollback: async () => {}, commit: async () => {}, release() {},
        async execute(sql, params) {
          if (sql.startsWith('SELECT')) return [[target]]
          assert.match(sql, /SET name = \?, username = \?, role_id = \?/)
          target = { ...target, role_id: params[2] }
          return [{ affectedRows: 1 }]
        },
      }
    },
  })
  const { username, name } = employee
  const created = await service.create({ name, username, password: 'staff-password', roleId })
  assert.equal(created.roleId, roleId)
  assert.equal((await service.update(created.id, { name, username, roleId: 'employee' }, admin)).roleId, 'employee')
  await assert.rejects(service.update(created.id, { name, username, roleId: 'super_admin' }, admin), { status: 400 })
  target = admin
  await assert.rejects(service.update(admin.id, { name, username, roleId }, admin), { status: 403 })
})
