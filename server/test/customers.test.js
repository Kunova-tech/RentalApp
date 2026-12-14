import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { DEFAULT_PERMISSIONS } from '../../src/utils/permissions.js'
import { getDatabaseConfig } from '../src/config/database.js'
import { openDatabase } from '../src/database/connection.js'
import { CUSTOMER_COLUMNS, customerJson } from '../src/models/customerModel.js'
import { customerId, validateCustomer } from '../src/validators/customerValidator.js'

const individual = { name: "陈 O'Connor", phone: '+60 12-345 6789', location: 'Johor Bahru, Johor' }
const company = { company: 'Rental Sdn Bhd', companyNo: '202601234567', companyLocation: 'Johor', rep: 'Chan', repPhone: '0123456789' }
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const row = (id, values) => ({ id: typeof id === 'number' ? uuid(id) : id, ...Object.fromEntries(Object.entries(CUSTOMER_COLUMNS).map(([field, column]) => [column, values[field] ?? ''])) })

async function fixture(t, steps) {
  const db = { execute: async (sql, params) => {
    const step = steps.shift()
    assert.ok(step, `Unexpected query: ${sql}`)
    assert.match(sql, step.sql)
    if (typeof step.params === 'function') step.params(params)
    else if (step.params) assert.deepEqual(params, step.params)
    return [typeof step.result === 'function' ? step.result(params) : step.result]
  } }
  const app = createApp(db, { authenticate: async () => ({ id: 'test-admin', role: 'admin', permissions: DEFAULT_PERMISSIONS }) })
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
  assert.deepEqual(customerJson(row(1, company)), { id: uuid(1), status: 'enable', createdAt: null, name: '', phone: '', location: '', ...company })
})

test('validation rejects incomplete details, invalid phones, types and excessive lengths', () => {
  for (const invalid of [null, [], {}, { name: 'Chan' }, { ...individual, phone: '123' },
    { rep: 'Chan' }, { ...company, repPhone: '123' }, { name: 123 }, { phone: null },
    { ...individual, name: 'x'.repeat(121) }, { company: 'x'.repeat(256) }]) {
    assert.throws(() => validateCustomer(invalid), (error) => error.status === 400)
  }
  assert.equal(customerId(uuid(1)), uuid(1))
  for (const id of ['1', 'C-1000', 'C-1 OR 1=1', 'C-99999999999999999999']) {
    assert.throws(() => customerId(id), (error) => error.status === 400)
  }
})

test('API creates all fields using bound parameters and returns the saved customer', async (t) => {
  const values = { ...individual, ...company }
  let savedId
  const request = await fixture(t, [
    { sql: /^INSERT INTO customers \(id, name, phone, location, company, company_no, company_location, rep, rep_phone\) VALUES \(\?, \?, \?, \?, \?, \?, \?, \?, \?\)$/, params: (params) => {
      savedId = customerId(params[0])
      assert.equal(savedId[14], '4')
      assert.deepEqual(params.slice(1), validateCustomer(values))
    }, result: {} },
    { sql: /SELECT \* FROM customers WHERE id = \?$/, params: (params) => assert.deepEqual(params, [savedId]), result: () => [row(savedId, values)] },
  ])
  const response = await request('/api/customers', 'POST', values)
  assert.deepEqual(response, { status: 201, body: { data: { id: savedId, status: 'enable', createdAt: null, ...values } } })
})

test('list returns every active row (including more than 100) and reads one customer', async (t) => {
  const rows = Array.from({ length: 105 }, (_, i) => row(i + 1, individual))
  const request = await fixture(t, [
    { sql: /^SELECT \* FROM customers WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC$/, result: rows },
    { sql: /WHERE id = \? AND deleted_at IS NULL$/, params: [uuid(1)], result: [rows[0]] },
    { sql: /WHERE id = \? AND deleted_at IS NULL$/, params: [uuid(999)], result: [] },
  ])
  const listed = await request('/api/customers')
  assert.equal(listed.body.data.length, 105)
  assert.equal((await request('/api/customers/00000000-0000-4000-8000-000000000001')).body.data.name, individual.name)
  assert.equal((await request('/api/customers/00000000-0000-4000-8000-000000000999')).status, 404)
})

test('update replaces all fields, allowing removal of personal details for company-only customer', async (t) => {
  const request = await fixture(t, [
    { sql: /^UPDATE customers SET name = \?, phone = \?, location = \?, company = \?, company_no = \?, company_location = \?, rep = \?, rep_phone = \? WHERE id = \? AND deleted_at IS NULL$/, params: [...validateCustomer(company), uuid(1)], result: { affectedRows: 1 } },
    { sql: /SELECT \* FROM customers WHERE id = \? AND deleted_at IS NULL$/, params: [uuid(1)], result: [row(1, company)] },
    { sql: /UPDATE customers SET/, result: { affectedRows: 0 } },
  ])
  const updated = await request('/api/customers/00000000-0000-4000-8000-000000000001', 'PUT', company)
  assert.equal(updated.status, 200)
  assert.equal(updated.body.data.name, '')
  assert.equal(updated.body.data.companyNo, company.companyNo)
  assert.equal((await request('/api/customers/00000000-0000-4000-8000-000000000999', 'PUT', company)).status, 404)
})

test('delete hides customer and restore returns the same identifier and details', async (t) => {
  const request = await fixture(t, [
    { sql: /^UPDATE customers SET deleted_at = CURRENT_TIMESTAMP\(3\) WHERE id = \? AND deleted_at IS NULL$/, params: [uuid(1)], result: { affectedRows: 1 } },
    { sql: /WHERE id = \? AND deleted_at IS NULL$/, params: [uuid(1)], result: [] },
    { sql: /^UPDATE customers SET deleted_at = NULL WHERE id = \? AND deleted_at IS NOT NULL$/, params: [uuid(1)], result: { affectedRows: 1 } },
    { sql: /WHERE id = \? AND deleted_at IS NULL$/, params: [uuid(1)], result: [row(1, individual)] },
    { sql: /deleted_at IS NOT NULL$/, result: { affectedRows: 0 } },
    { sql: /deleted_at IS NULL$/, result: { affectedRows: 0 } },
  ])
  assert.equal((await request('/api/customers/00000000-0000-4000-8000-000000000001', 'DELETE')).status, 204)
  assert.equal((await request('/api/customers/00000000-0000-4000-8000-000000000001')).status, 404)
  const restored = await request('/api/customers/00000000-0000-4000-8000-000000000001/restore', 'POST')
  assert.equal(restored.body.data.id, uuid(1))
  assert.equal(restored.body.data.name, individual.name)
  assert.equal((await request('/api/customers/00000000-0000-4000-8000-000000000001/restore', 'POST')).status, 404)
  assert.equal((await request('/api/customers/00000000-0000-4000-8000-000000000999', 'DELETE')).status, 404)
})

test('invalid requests never reach the database', async (t) => {
  const request = await fixture(t, [])
  for (const body of [{}, { ...individual, phone: false }, { companyNo: '123' }]) {
    assert.equal((await request('/api/customers', 'POST', body)).status, 400)
  }
  assert.equal((await request('/api/customers/00000000-0000-4000-8000-000000000001', 'PUT', { company: '' })).status, 400)
  assert.equal((await request('/api/customers/invalid', 'DELETE')).status, 400)
  assert.equal((await request('/api/customers/00000000-0000-4000-8000-000000000001/restore')).status, 405)
  assert.equal((await request('/api/customers', 'POST')).status, 415)
  assert.equal((await request('/api/customers', 'POST', { company: 'x'.repeat(17000) })).status, 413)
})

test('company name, number and address are required on create and update once company details are entered', async (t) => {
  const request = await fixture(t, [])
  for (const field of ['company', 'companyNo', 'companyLocation']) {
    const values = { ...individual, ...company, [field]: '  \n ' }
    const expected = `error.${field}`
    assert.throws(() => validateCustomer(values), (error) => error.fields[field] === expected)
    for (const [path, method] of [['/api/customers', 'POST'], ['/api/customers/00000000-0000-4000-8000-000000000001', 'PUT']]) {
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
    if (sql === 'SHOW COLUMNS FROM machines') return [['status', 'price_per_month', 'availability_override', 'purchase_date', 'tes_no_prefix'].map((Field) => ({ Field }))]
    if (sql === 'SHOW COLUMNS FROM process_reports') return [[{ Field: 'deleted_by' }, { Field: 'process_number' }, { Field: 'process_label' }]]
    if (sql === 'SHOW COLUMNS FROM agreement_reports') return [['process_ids', 'updated_at', 'updated_by'].map((Field) => ({ Field }))]
    if (sql === "SHOW TABLES LIKE 'machine_options'") return [[{ table: 'machine_options' }]]
    if (sql === 'SHOW COLUMNS FROM machine_options') return [[{ Field: 'kind' }, { Field: 'name' }, { Field: 'option_value' }]]
    if (sql === "SHOW COLUMNS FROM employees LIKE 'status'") return [[{ Field: 'status' }]]
    if (sql === "SHOW COLUMNS FROM employees LIKE 'role_id'") return [[{ Field: 'role_id' }]]
    if (sql === 'SHOW COLUMNS FROM processes') return [['updated_at', 'status', 'end_date', 'returned_at', 'rental_time', 'return_time', 'price', 'rate', 'rate_unit', 'customer_id', 'process_label'].map((Field) => ({ Field }))]
    if (sql.startsWith('ALTER TABLE')) {
      for (const match of sql.matchAll(/ADD COLUMN (\w+)/g)) columns.push(match[1])
    }
    return [[]]
  }, on() {}, end: async () => {} }
  await openDatabase({}, () => pool)
  await openDatabase({}, () => pool)
  assert.equal(queries.filter((sql) => sql.startsWith('ALTER TABLE')).length, 1)
  assert.ok(columns.includes('company_no') && columns.includes('deleted_at') && columns.includes('status'))
  const retiredAgreementTables = new Set(['DROP TABLE IF EXISTS agreement_numbers', 'DROP TABLE IF EXISTS agreement_counter'])
  assert.ok(queries.every((sql) => !/DROP|TRUNCATE/.test(sql) || retiredAgreementTables.has(sql)))
})

test('customer status can be disabled and re-enabled, and survives listing and editing', async (t) => {
  const disabled = { ...row(1, company), status: 'disable' }
  const request = await fixture(t, [
    { sql: /^UPDATE customers SET status = \? WHERE id = \? AND deleted_at IS NULL$/, params: ['disable', uuid(1)], result: { affectedRows: 1 } },
    { sql: /SELECT \* FROM customers WHERE id = \? AND deleted_at IS NULL$/, result: [disabled] },
    { sql: /SELECT \* FROM customers WHERE deleted_at IS NULL/, result: [disabled] },
    { sql: /^UPDATE customers SET name = /, params: [...validateCustomer(company), uuid(1)], result: { affectedRows: 1 } },
    { sql: /SELECT \* FROM customers WHERE id = \? AND deleted_at IS NULL$/, result: [disabled] },
    { sql: /^UPDATE customers SET status = \? WHERE id = \? AND deleted_at IS NULL$/, params: ['enable', uuid(1)], result: { affectedRows: 1 } },
    { sql: /SELECT \* FROM customers WHERE id = \? AND deleted_at IS NULL$/, result: [row(1, company)] },
  ])
  assert.equal((await request(`/api/customers/${uuid(1)}/status`, 'PATCH', { status: 'disable' })).body.data.status, 'disable')
  assert.equal((await request('/api/customers')).body.data[0].status, 'disable')
  assert.equal((await request(`/api/customers/${uuid(1)}`, 'PUT', company)).body.data.status, 'disable')
  assert.equal((await request(`/api/customers/${uuid(1)}/status`, 'PATCH', { status: 'enable' })).body.data.status, 'enable')
})

test('customer status rejects invalid values and missing or deleted records', async (t) => {
  const request = await fixture(t, [
    { sql: /^UPDATE customers SET status = \? WHERE id = \? AND deleted_at IS NULL$/, result: { affectedRows: 0 } },
  ])
  for (const body of [null, {}, { status: true }, { status: 'invalid' }]) {
    assert.equal((await request(`/api/customers/${uuid(1)}/status`, 'PATCH', body)).status, 400)
  }
  assert.equal((await request('/api/customers/invalid/status', 'PATCH', { status: 'disable' })).status, 400)
  assert.equal((await request(`/api/customers/${uuid(1)}/status`, 'GET')).status, 405)
  assert.equal((await request(`/api/customers/${uuid(1)}/status`, 'PATCH', { status: 'disable' })).status, 404)
})

test('database rejects invalid configuration and closes failed connections', async () => {
  assert.throws(() => getDatabaseConfig({ DB_PORT: 'abc' }))
  let closed = false
  await assert.rejects(openDatabase({}, () => ({ on() {}, execute: async () => { throw new Error('offline') }, end: async () => { closed = true } })))
  assert.ok(closed)
})

test('customer timestamps are returned as ISO strings and missing dates remain empty', () => {
  const createdAt = '2026-11-19T06:30:00.000Z'
  assert.equal(customerJson({ ...row(1, company), created_at: new Date(createdAt) }).createdAt, createdAt)
  assert.equal(customerJson(row(1, company)).createdAt, null)
})

test('legacy numeric customer keys are widened before UUID backfill and restart resumes backfill', async () => {
  const { initializeCustomerSchema } = await import('../src/database/customerSchema.js')
  let type = 'int unsigned'
  const queries = []
  const fields = ['id', 'name', 'phone', 'created_at', 'location', 'company', 'company_no', 'company_location', 'rep', 'rep_phone', 'deleted_at', 'status']
  const db = { execute: async (sql) => {
    queries.push(sql)
    if (sql === 'SHOW COLUMNS FROM customers') return [fields.map((Field) => ({ Field, Type: Field === 'id' ? type : 'varchar(255)' }))]
    if (sql.startsWith('ALTER TABLE customers MODIFY')) type = 'char(36)'
    return [[]]
  } }
  await initializeCustomerSchema(db)
  await initializeCustomerSchema(db)
  const alterations = queries.filter((sql) => sql.startsWith('ALTER TABLE'))
  assert.deepEqual(alterations, ['ALTER TABLE customers MODIFY COLUMN id CHAR(36) NOT NULL'])
  const backfills = queries.filter((sql) => sql.startsWith('UPDATE customers SET id'))
  assert.equal(backfills.length, 2)
  assert.ok(queries.indexOf(alterations[0]) < queries.indexOf(backfills[0]))
  assert.match(backfills[0], /WHERE id REGEXP/)
})
