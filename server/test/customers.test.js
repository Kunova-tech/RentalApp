import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { getDatabaseConfig } from '../src/config/database.js'
import { openDatabase } from '../src/database/connection.js'
import { CUSTOMER_COLUMNS, customerJson } from '../src/models/customerModel.js'
import { customerId, validateCustomer } from '../src/validators/customerValidator.js'

const individual = { name: "陈 O'Connor", phone: '+60 12-345 6789', location: 'Johor Bahru, Johor' }
const company = { company: 'Rental Sdn Bhd', companyNo: '202601234567', companyLocation: 'Johor', rep: 'Chan', repPhone: '0123456789' }
const row = (id, values) => ({ id, ...Object.fromEntries(Object.entries(CUSTOMER_COLUMNS).map(([field, column]) => [column, values[field] ?? ''])) })

async function fixture(t, steps) {
  const db = { execute: async (sql, params) => {
    const step = steps.shift()
    assert.ok(step, `Unexpected query: ${sql}`)
    assert.match(sql, step.sql)
    if (step.params) assert.deepEqual(params, step.params)
    return [step.result]
  } }
  const app = createApp(db)
  t.after(() => {
    assert.equal(steps.length, 0, 'All expected database queries were executed')
  })
  // Exercise the actual HTTP handler without opening sockets; works in restricted environments.
  return (path, method = 'GET', body) => new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    req.method = method
    req.url = path
    req.headers = body === undefined ? {} : { 'content-type': 'application/json' }
    let status
    app.emit('request', req, {
      writeHead(code) { status = code },
      end(data) { resolve({ status, body: data ? JSON.parse(data) : null }) },
    })
  })
}

test('validation allows individual, company-only, and combined customers; trims fields', () => {
  assert.equal(validateCustomer({ ...individual, name: ' Chan ' })[0], 'Chan')
  assert.equal(validateCustomer(company)[0], '')
  assert.equal(validateCustomer({ ...individual, ...company }).length, 8)
  assert.deepEqual(customerJson(row(1, company)), { id: 'C-1001', name: '', phone: '', location: '', ...company })
})

test('validation rejects incomplete details, invalid phones, types and excessive lengths', () => {
  for (const invalid of [null, [], {}, { name: 'Chan' }, { ...individual, phone: '123' },
    { rep: 'Chan' }, { ...company, repPhone: '123' }, { name: 123 }, { phone: null },
    { ...individual, name: 'x'.repeat(121) }, { company: 'x'.repeat(256) }]) {
    assert.throws(() => validateCustomer(invalid), (error) => error.status === 400)
  }
  assert.equal(customerId('C-1001'), 1)
  for (const id of ['1', 'C-1000', 'C-1 OR 1=1', 'C-99999999999999999999']) {
    assert.throws(() => customerId(id), (error) => error.status === 400)
  }
})

test('API creates all fields using bound parameters and returns the saved customer', async (t) => {
  const values = { ...individual, ...company }
  const request = await fixture(t, [
    { sql: /^INSERT INTO customers \(name, phone, location, company, company_no, company_location, rep, rep_phone\) VALUES \(\?, \?, \?, \?, \?, \?, \?, \?\)$/, params: validateCustomer(values), result: { insertId: 1 } },
    { sql: /SELECT \* FROM customers WHERE id = \?$/, params: [1], result: [row(1, values)] },
  ])
  assert.deepEqual(await request('/api/customers', 'POST', values), { status: 201, body: { data: { id: 'C-1001', ...values } } })
})

test('list returns every active row (including more than 100) and reads one customer', async (t) => {
  const rows = Array.from({ length: 105 }, (_, i) => row(i + 1, individual))
  const request = await fixture(t, [
    { sql: /^SELECT \* FROM customers WHERE deleted_at IS NULL ORDER BY id DESC$/, result: rows },
    { sql: /WHERE id = \? AND deleted_at IS NULL$/, params: [1], result: [rows[0]] },
    { sql: /WHERE id = \? AND deleted_at IS NULL$/, params: [999], result: [] },
  ])
  const listed = await request('/api/customers')
  assert.equal(listed.body.data.length, 105)
  assert.equal((await request('/api/customers/C-1001')).body.data.name, individual.name)
  assert.equal((await request('/api/customers/C-1999')).status, 404)
})

test('update replaces all fields, allowing removal of personal details for company-only customer', async (t) => {
  const request = await fixture(t, [
    { sql: /^UPDATE customers SET name = \?, phone = \?, location = \?, company = \?, company_no = \?, company_location = \?, rep = \?, rep_phone = \? WHERE id = \? AND deleted_at IS NULL$/, params: [...validateCustomer(company), 1], result: { affectedRows: 1 } },
    { sql: /SELECT \* FROM customers WHERE id = \? AND deleted_at IS NULL$/, params: [1], result: [row(1, company)] },
    { sql: /UPDATE customers SET/, result: { affectedRows: 0 } },
  ])
  const updated = await request('/api/customers/C-1001', 'PUT', company)
  assert.equal(updated.status, 200)
  assert.equal(updated.body.data.name, '')
  assert.equal(updated.body.data.companyNo, company.companyNo)
  assert.equal((await request('/api/customers/C-1999', 'PUT', company)).status, 404)
})

test('delete hides customer and restore returns the same identifier and details', async (t) => {
  const request = await fixture(t, [
    { sql: /^UPDATE customers SET deleted_at = CURRENT_TIMESTAMP\(3\) WHERE id = \? AND deleted_at IS NULL$/, params: [1], result: { affectedRows: 1 } },
    { sql: /WHERE id = \? AND deleted_at IS NULL$/, params: [1], result: [] },
    { sql: /^UPDATE customers SET deleted_at = NULL WHERE id = \? AND deleted_at IS NOT NULL$/, params: [1], result: { affectedRows: 1 } },
    { sql: /WHERE id = \? AND deleted_at IS NULL$/, params: [1], result: [row(1, individual)] },
    { sql: /deleted_at IS NOT NULL$/, result: { affectedRows: 0 } },
    { sql: /deleted_at IS NULL$/, result: { affectedRows: 0 } },
  ])
  assert.equal((await request('/api/customers/C-1001', 'DELETE')).status, 204)
  assert.equal((await request('/api/customers/C-1001')).status, 404)
  const restored = await request('/api/customers/C-1001/restore', 'POST')
  assert.equal(restored.body.data.id, 'C-1001')
  assert.equal(restored.body.data.name, individual.name)
  assert.equal((await request('/api/customers/C-1001/restore', 'POST')).status, 404)
  assert.equal((await request('/api/customers/C-1999', 'DELETE')).status, 404)
})

test('invalid requests never reach the database', async (t) => {
  const request = await fixture(t, [])
  for (const body of [{}, { ...individual, phone: false }, { companyNo: '123' }]) {
    assert.equal((await request('/api/customers', 'POST', body)).status, 400)
  }
  assert.equal((await request('/api/customers/C-1001', 'PUT', { company: '' })).status, 400)
  assert.equal((await request('/api/customers/invalid', 'DELETE')).status, 400)
  assert.equal((await request('/api/customers/C-1001/restore')).status, 405)
  assert.equal((await request('/api/customers', 'POST')).status, 415)
  assert.equal((await request('/api/customers', 'POST', { company: 'x'.repeat(17000) })).status, 413)
})

test('company name, number and address are required on create and update once company details are entered', async (t) => {
  const request = await fixture(t, [])
  for (const field of ['company', 'companyNo', 'companyLocation']) {
    const values = { ...individual, ...company, [field]: '  \n ' }
    const expected = `error.${field}`
    assert.throws(() => validateCustomer(values), (error) => error.fields[field] === expected)
    for (const [path, method] of [['/api/customers', 'POST'], ['/api/customers/C-1001', 'PUT']]) {
      const result = await request(path, method, values)
      assert.equal(result.status, 400)
      assert.equal(result.body.fields[field], expected)
    }
  }
  assert.equal(validateCustomer(individual)[0], individual.name)
})

test('an empty form reports required guidance for every field while either complete group is accepted', () => {
  assert.throws(() => validateCustomer({}), (error) => {
    assert.deepEqual(error.fields, {
      name: 'error.name', phone: 'error.phone', location: 'error.location',
      company: 'error.company', companyNo: 'error.companyNo', companyLocation: 'error.companyLocation',
    })
    return true
  })
  assert.doesNotThrow(() => validateCustomer(individual))
  assert.doesNotThrow(() => validateCustomer(company))
})

test('representative name and phone are optional, but a provided phone must be valid', () => {
  const { rep, repPhone, ...details } = company
  for (const optional of [{}, { rep }, { repPhone }, { rep: '', repPhone: '  ' }]) {
    assert.doesNotThrow(() => validateCustomer({ ...details, ...optional }))
  }
  assert.throws(() => validateCustomer({ ...details, repPhone: '123' }),
    (error) => error.fields.repPhone === 'error.phoneFormat')
})

test('schema upgrade preserves existing columns and becomes a no-op on subsequent startup', async () => {
  const columns = ['id', 'name', 'phone', 'created_at']
  const queries = []
  const pool = { execute: async (sql) => {
    queries.push(sql)
    if (sql === 'SHOW COLUMNS FROM customers') return [columns.map((Field) => ({ Field }))]
    if (sql.startsWith('ALTER TABLE')) {
      for (const match of sql.matchAll(/ADD COLUMN (\w+)/g)) columns.push(match[1])
    }
    return [[]]
  }, end: async () => {} }
  await openDatabase({}, () => pool)
  await openDatabase({}, () => pool)
  assert.equal(queries.filter((sql) => sql.startsWith('ALTER TABLE')).length, 1)
  assert.ok(columns.includes('company_no') && columns.includes('deleted_at'))
  assert.ok(queries.every((sql) => !/DROP|TRUNCATE/.test(sql)))
})

test('database rejects invalid configuration and closes failed connections', async () => {
  assert.throws(() => getDatabaseConfig({ DB_PORT: 'abc' }))
  let closed = false
  await assert.rejects(openDatabase({}, () => ({ execute: async () => { throw new Error('offline') }, end: async () => { closed = true } })))
  assert.ok(closed)
})
