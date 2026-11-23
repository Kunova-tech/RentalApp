import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { initializeReportSchema } from '../src/database/reportSchema.js'
import { createMachineRepository } from '../src/repositories/machineRepository.js'

const customerId = '00000000-0000-4000-8000-000000000002'
const input = { machineId: 'M-1001', customerId, rentalDate: '2026-11-19', endDate: '', price: '200.50', rentalTime: '09:00' }

function fixture(t, authenticated = true) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`
    CREATE TABLE machines (id INTEGER PRIMARY KEY, tes_no TEXT, unit_no TEXT, brand TEXT, model TEXT, is_broken INTEGER DEFAULT 0, status TEXT DEFAULT 'enable', deleted_at TEXT);
    CREATE TABLE customers (id TEXT PRIMARY KEY, name TEXT, company TEXT, status TEXT DEFAULT 'enable', deleted_at TEXT);
    CREATE TABLE processes (id TEXT PRIMARY KEY, machine_id INTEGER, customer_id TEXT, price NUMERIC,
      rental_date TEXT, end_date TEXT, rental_time TEXT, return_time TEXT, returned_at TEXT,
      status TEXT DEFAULT 'enable', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE process_reports (id TEXT PRIMARY KEY, snapshot TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, deleted_at TEXT);
    INSERT INTO machines (id, tes_no, unit_no, brand, model) VALUES (1, 'TES0001', 'UNIT001', 'Brand', 'Model');
  `)
  db.prepare('INSERT INTO customers (id, name, company) VALUES (?, ?, ?)').run(customerId, 'Chan', 'Rental Co')
  const execute = async (sql, params = []) => {
    // Run the production queries against SQLite with only dialect differences translated.
    const query = sql.replaceAll(' FOR UPDATE', '')
      .replaceAll('DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))', "'2026-11-23'")
      .replaceAll('CURRENT_TIMESTAMP(3)', 'CURRENT_TIMESTAMP')
      .replace(/DATE_FORMAT\(([^,]+), '%Y-%m-%d'\)/g, "strftime('%Y-%m-%d', $1)")
    const statement = db.prepare(query)
    if (query.trimStart().startsWith('SELECT')) return [statement.all(...params)]
    const result = statement.run(...params)
    return [{ affectedRows: result.changes, insertId: result.lastInsertRowid }]
  }
  const connection = {
    execute,
    async beginTransaction() { db.exec('BEGIN') },
    async commit() { db.exec('COMMIT') },
    async rollback() { db.exec('ROLLBACK') },
    release() {},
  }
  const app = createApp({ execute, getConnection: async () => connection }, { authenticate: async () => {
    if (!authenticated) throw Object.assign(new Error('Sign in required.'), { status: 401 })
    return { role: 'employee' }
  } })
  const request = (path, method = 'GET', body) => new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(req, { url: path, method, headers: body === undefined ? {} : { 'content-type': 'application/json' } })
    let status
    app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
  })
  return { db, request, machines: createMachineRepository({ execute }) }
}

test('creating a process records its full original snapshot once, unaffected by subsequent edits', async (t) => {
  const { db, request } = fixture(t)
  const created = await request('/api/processes', 'POST', input)
  assert.equal(created.status, 201)
  const process = created.body.data
  const reports = (await request('/api/reports')).body.data
  assert.equal(reports.length, 1)
  assert.equal(reports[0].id, process.id)
  assert.equal(reports[0].machine.unitNo, 'UNIT001')
  assert.equal(reports[0].customer.name, 'Chan')
  assert.equal(reports[0].price, 200.5)
  assert.equal(reports[0].rentalTime, '09:00')
  assert.equal(reports[0].endDate, null)
  assert.equal(reports[0].deletedAt, null)
  db.exec("UPDATE machines SET unit_no = 'CHANGED'; UPDATE customers SET name = 'Changed'")
  assert.equal((await request(`/api/processes/${process.id}`, 'PUT', { ...input, price: '400' })).status, 200)
  assert.deepEqual((await request('/api/reports')).body.data, reports)
})

test('deleting from reports removes the process while retaining the original report and deletion timestamp', async (t) => {
  const { request, machines } = fixture(t)
  const process = (await request('/api/processes', 'POST', input)).body.data
  assert.equal((await machines.find(1)).availability, 'rented_out')
  const removed = await request(`/api/reports/${process.id}`, 'DELETE')
  assert.equal(removed.status, 200)
  assert.ok(removed.body.data.deletedAt)
  assert.equal(removed.body.data.machine.unitNo, 'UNIT001')
  assert.equal((await request(`/api/processes/${process.id}`)).status, 404)
  assert.deepEqual((await request('/api/processes')).body.data, [])
  assert.equal((await machines.find(1)).availability, 'in_stock')
  assert.deepEqual((await request('/api/reports')).body.data, [removed.body.data])
  assert.deepEqual((await request(`/api/reports/${process.id}`, 'DELETE')).body.data, removed.body.data)
})

test('deleting a process directly also preserves and marks its report', async (t) => {
  const { request } = fixture(t)
  const process = (await request('/api/processes', 'POST', input)).body.data
  assert.equal((await request(`/api/processes/${process.id}`, 'DELETE')).status, 200)
  const reports = (await request('/api/reports')).body.data
  assert.equal(reports.length, 1)
  assert.ok(reports[0].deletedAt)
})

test('a report creation failure rolls back the new process as well', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { db, request } = fixture(t)
  db.exec("CREATE TRIGGER fail_report BEFORE INSERT ON process_reports BEGIN SELECT RAISE(ABORT, 'Report insert failed'); END")
  assert.equal((await request('/api/processes', 'POST', input)).status, 500)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM processes').get().count, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM process_reports').get().count, 0)
})

test('a report deletion-marking failure rolls back process deletion', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { db, request } = fixture(t)
  const process = (await request('/api/processes', 'POST', input)).body.data
  db.exec("CREATE TRIGGER fail_report BEFORE UPDATE ON process_reports BEGIN SELECT RAISE(ABORT, 'Report update failed'); END")
  assert.equal((await request(`/api/reports/${process.id}`, 'DELETE')).status, 500)
  assert.equal((await request(`/api/processes/${process.id}`)).status, 200)
  assert.equal((await request('/api/reports')).body.data[0].deletedAt, null)
})

test('reports require authentication and reject malformed IDs, missing records and unsupported methods', async (t) => {
  const { request } = fixture(t)
  assert.equal((await request('/api/reports/invalid', 'DELETE')).status, 400)
  assert.equal((await request(`/api/reports/${customerId}`, 'DELETE')).status, 404)
  assert.equal((await request('/api/reports', 'POST', {})).status, 405)
  assert.equal((await request(`/api/reports/${customerId}`, 'PUT', {})).status, 405)
  const anonymous = fixture(t, false)
  assert.equal((await anonymous.request('/api/reports')).status, 401)
  assert.equal((await anonymous.request(`/api/reports/${customerId}`, 'DELETE')).status, 401)
})

test('report schema is additive and has no cascading dependency on processes', async () => {
  let query
  await initializeReportSchema({ async execute(sql) { query = sql; return [[]] } })
  assert.match(query, /CREATE TABLE IF NOT EXISTS process_reports/)
  assert.match(query, /snapshot JSON NOT NULL/)
  assert.match(query, /deleted_at TIMESTAMP\(3\) NULL DEFAULT NULL/)
  assert.doesNotMatch(query, /FOREIGN KEY|ON DELETE/)
})
