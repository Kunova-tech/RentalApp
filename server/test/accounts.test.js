import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { createAccountService, hashPassword, verifyPassword, validateAccount } from '../src/services/accountService.js'
import { initializeEmployeeSchema } from '../src/database/employeeSchema.js'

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
    return [[]]
  } })
  const result = await request('/api/auth/login', 'POST', { username: 'superadmin', password: 'test-password', remember: true }, '')
  assert.equal(result.status, 200)
  assert.match(result.headers['Set-Cookie'], /HttpOnly; SameSite=Strict; Max-Age=2592000/)
  const session = result.headers['Set-Cookie'].split(';')[0]
  assert.notEqual(session.split('=')[1], storedHash)
  assert.equal(result.body.data.password_hash, undefined)
  assert.equal((await request('/api/auth/logout', 'POST', {}, session)).status, 200)
  assert.ok(loggedOut)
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
