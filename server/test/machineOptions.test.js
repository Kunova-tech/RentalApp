import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { DEFAULT_PERMISSIONS } from '../../src/utils/permissions.js'
import { machineOptionNames, machineTypeLabel } from '../../src/utils/machineOptions.js'
import { initializeMachineOptionSchema } from '../src/database/machineOptionSchema.js'

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`CREATE TABLE machine_options (kind TEXT, name TEXT COLLATE NOCASE, option_value TEXT, PRIMARY KEY (kind, name));
    CREATE TABLE machines (machine_type TEXT, brand TEXT, model TEXT);
    INSERT INTO machine_options (kind, name) VALUES ('type', 'genset'), ('brand', 'Denyo'), ('model', 'DCA-200');
    INSERT INTO machines VALUES ('genset', 'Denyo', 'DCA-200');`)
  const adapter = { async execute(sql, params = []) {
    const query = sql.replace('ON DUPLICATE KEY UPDATE', 'ON CONFLICT(kind, name) DO UPDATE SET')
    const statement = db.prepare(query)
    if (sql.startsWith('SELECT')) return [statement.all(...params)]
    return [{ affectedRows: statement.run(...params).changes }]
  } }
  const request = (body, method = body === undefined ? 'GET' : 'POST', authenticated = true, path = '', permissions = DEFAULT_PERMISSIONS) => {
    // Recreate the app each time: names persist independently of the frontend session.
    const app = createApp(adapter, { authenticate: async () => {
      if (!authenticated) throw Object.assign(new Error('Sign in required.'), { status: 401 })
      return { role: 'employee', permissions }
    } })
    return new Promise((resolve) => {
      const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
      Object.assign(req, { method, url: `/api/machine-options${path}`, headers: body === undefined ? {} : { 'content-type': 'application/json' } })
      let status
      app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
    })
  }
  return { request, db }
}

test('the default No prefix persists across sessions and requires Machine Create to change', async (t) => {
  const { request, db } = fixture(t)
  const path = '/no-prefix'
  assert.equal((await request(undefined, 'GET', true, path)).body.data, '')
  assert.equal((await request({ prefix: 'ac-' }, 'POST', true, path, { machine: 'view' })).status, 403)
  assert.equal((await request({ prefix: '123' }, 'POST', true, path)).status, 400)
  assert.equal((await request({ prefix: ' ac- ' }, 'POST', true, path)).body.data, 'AC-')
  assert.equal((await request({ prefix: 'GT' }, 'POST', true, path)).body.data, 'GT')
  assert.equal((await request(undefined, 'GET', true, path)).body.data, 'GT')
  assert.equal((await request({ prefix: '' }, 'POST', true, path)).body.data, '')
  assert.equal((await request(undefined, 'GET', true, path)).body.data, '')
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM machine_options WHERE kind = 'no'").get().count, 1)
  assert.equal((await request()).body.data.length, 3)
})

test('custom types, brands and models persist across sessions and merge with existing machine values', async (t) => {
  const { request } = fixture(t)
  for (const [kind, names] of [['type', ['Excavator', '挖掘机']], ['brand', ['Custom Brand']], ['model', ['Custom Model']]]) {
    const result = await request({ kind, names })
    assert.equal(result.status, 201)
    for (const name of names) assert.ok(result.body.data.some((row) => row.kind === kind && row.name === name))
  }
  const saved = (await request()).body.data
  assert.ok(saved.some((row) => row.kind === 'type' && row.name === 'Excavator'))
  assert.ok(saved.some((row) => row.kind === 'brand' && row.name === 'Denyo'))
  assert.ok(saved.some((row) => row.kind === 'model' && row.name === 'DCA-200'))
  assert.equal((await request({ kind: 'type', names: [' excavator ', 'Excavator'] })).status, 201)
  assert.deepEqual((await request()).body.data, saved)
})

test('invalid option batches are rejected atomically and writes require authentication', async (t) => {
  const { request, db } = fixture(t)
  for (const body of [null, {}, { kind: 'other', names: ['Name'] }, { kind: 'type', names: [] },
    { kind: 'type', names: ['Valid', ''] }, { kind: 'type', names: ['x'.repeat(41)] },
    { kind: 'brand', names: [42] }, { kind: 'model', names: ['x'.repeat(121)] },
    { kind: 'type', names: Array(11).fill('Name') }]) {
    assert.equal((await request(body)).status, 400)
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM machine_options').get().count, 3)
  assert.equal((await request({ kind: 'type', names: ['Name'] }, 'POST', false)).status, 401)
  assert.equal((await request(undefined, 'GET', false)).status, 401)
  assert.equal((await request(undefined, 'PATCH')).status, 405)
})

test('deleting options physically removes rows while preserving machine records and allows adding the name again', async (t) => {
  const { request, db } = fixture(t)
  await request({ kind: 'brand', names: ['Custom Brand'] })
  await request({ kind: 'model', names: ['Custom Brand'] })
  for (const [kind, name] of [['brand', 'Custom Brand'], ['type', 'genset'], ['brand', 'Denyo'], ['model', 'DCA-200']]) {
    const removed = await request({ kind, name }, 'DELETE')
    assert.equal(removed.status, 200)
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM machine_options WHERE kind = ? AND name = ?').get(kind, name).count, 0)
    assert.ok(!removed.body.data.some((row) => row.kind === kind && row.name === name))
    assert.ok(!(await request()).body.data.some((row) => row.kind === kind && row.name === name))
    assert.equal((await request({ kind, name }, 'DELETE')).status, 200)
  }
  assert.deepEqual({ ...db.prepare('SELECT * FROM machines').get() }, { machine_type: 'genset', brand: 'Denyo', model: 'DCA-200' })
  assert.deepEqual((await request()).body.data, [{ kind: 'model', name: 'Custom Brand' }])
  const restored = await request({ kind: 'brand', names: ['custom brand'] })
  assert.equal(restored.status, 201)
  assert.ok(restored.body.data.some((row) => row.kind === 'brand' && row.name === 'custom brand'))
})

test('delete validates names, requires authentication and preserves options if saving fails', async (t) => {
  const { request, db } = fixture(t)
  for (const body of [null, {}, { kind: 'other', name: 'Name' }, { kind: 'type', name: '' },
    { kind: 'brand', name: 123 }, { kind: 'type', name: 'x'.repeat(41) }]) {
    assert.equal((await request(body, 'DELETE')).status, 400)
  }
  assert.equal((await request({ kind: 'brand', name: 'Denyo' }, 'DELETE', false)).status, 401)
  const original = (await request()).body.data
  db.exec("CREATE TRIGGER fail_delete BEFORE DELETE ON machine_options BEGIN SELECT RAISE(ABORT, 'Delete failed'); END")
  t.mock.method(console, 'error', () => {})
  assert.equal((await request({ kind: 'brand', name: 'Denyo' }, 'DELETE')).status, 500)
  assert.deepEqual((await request()).body.data, original)
})

test('option schema upgrade imports historical names once, removes deleted rows and drops the old flag', async () => {
  let columns = [{ Field: 'kind' }, { Field: 'name' }, { Field: 'is_deleted' }]
  const alterations = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW TABLES')) return [[{ table: 'machine_options' }]]
    if (sql.startsWith('SHOW COLUMNS')) return [columns]
    if (/^(INSERT|DELETE|ALTER)/.test(sql)) alterations.push(sql)
    if (sql.includes('ADD COLUMN option_value')) columns.push({ Field: 'option_value' })
    if (sql.includes('DROP COLUMN is_deleted')) columns = columns.filter(({ Field }) => Field !== 'is_deleted')
    return [[]]
  } }
  await initializeMachineOptionSchema(db)
  await initializeMachineOptionSchema(db)
  assert.equal(alterations.length, 4)
  assert.match(alterations[0], /^ALTER TABLE machine_options ADD COLUMN option_value/)
  assert.match(alterations[1], /^INSERT IGNORE INTO machine_options/)
  assert.equal(alterations[2], 'DELETE FROM machine_options WHERE is_deleted = 1')
  assert.equal(alterations[3], 'ALTER TABLE machine_options DROP COLUMN is_deleted')
})

test('option labels preserve custom names and merge legacy browser names without duplicate choices', () => {
  const options = [{ kind: 'type', name: 'Excavator' }, { kind: 'brand', name: 'Brand' }]
  assert.deepEqual(machineOptionNames('type', options, [{ type: 'excavator' }], 'Crane', [{ en: 'Legacy Type' }]),
    ['Crane', 'Excavator', 'Legacy Type'])
  assert.equal(machineTypeLabel('genset'), 'Genset')
  assert.equal(machineTypeLabel('Excavator'), 'Excavator')
})

test('a new option table imports existing machine names once without a deletion column', async () => {
  let exists = false
  const writes = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW TABLES')) return [exists ? [{ table: 'machine_options' }] : []]
    if (sql.startsWith('SHOW COLUMNS')) return [[{ Field: 'kind' }, { Field: 'name' }, { Field: 'option_value' }]]
    if (sql.startsWith('CREATE TABLE')) { exists = true; assert.ok(!sql.includes('is_deleted')) }
    if (/^(INSERT|DELETE|ALTER)/.test(sql)) writes.push(sql)
    return [[]]
  } }
  await initializeMachineOptionSchema(db)
  await initializeMachineOptionSchema(db)
  assert.equal(writes.length, 1)
  assert.match(writes[0], /^INSERT IGNORE INTO machine_options/)
})
