import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { validateProcess } from '../src/validators/processValidator.js'
import { initializeProcessSchema } from '../src/database/processSchema.js'

const input = { machineId: 'M-1001', rentalDate: '2026-11-19', endDate: '2026-11-20' }
const id = '00000000-0000-4000-8000-000000000001'
function fixture({ missingMachine = false, missingProcess = false } = {}) {
  let row = { id: 1, process_id: id, rental_date: input.rentalDate, end_date: input.endDate, process_created_at: '2026-11-19T09:00:00.000Z', tes_no: 'TES0001', unit_no: 'UNIT001' }
  const events = []
  const connection = {
    beginTransaction: async () => { events.push('begin') },
    commit: async () => { events.push('commit') },
    rollback: async () => { events.push('rollback') },
    release: () => { events.push('release') },
    execute: async (sql, params) => {
      if (sql.startsWith('SELECT id FROM machines')) {
        assert.deepEqual(params, [1])
        assert.match(sql, /deleted_at IS NULL FOR UPDATE/)
        return [missingMachine ? [] : [{ id: 1 }]]
      }
      if (sql.startsWith('SELECT id FROM processes')) return [missingProcess ? [] : [{ id }]]
      if (sql.startsWith('INSERT')) {
        assert.match(params[0], /^[0-9a-f-]{36}$/)
        assert.notEqual(params[0], id)
        assert.deepEqual(params.slice(1), [1, input.rentalDate, input.endDate])
        row = { ...row, process_id: params[0] }
      } else {
        assert.equal(sql, 'UPDATE processes SET machine_id = ?, rental_date = ?, end_date = ? WHERE id = ?')
        assert.deepEqual(params, [1, input.rentalDate, input.endDate, id])
      }
      return [{ affectedRows: 1 }]
    },
  }
  const db = {
    getConnection: async () => connection,
    execute: async (sql) => {
      assert.match(sql, /FROM processes p JOIN machines m ON m.id = p.machine_id/)
      assert.match(sql, /DATE_FORMAT/)
      // Historical records remain readable after a machine is soft deleted.
      assert.ok(!sql.includes('deleted_at IS NULL'))
      return [missingProcess ? [] : [row]]
    },
  }
  const app = createApp(db, { authenticate: async () => ({ role: 'employee' }) })
  const request = (path = '', method = 'GET', body) => new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(req, { url: `/api/processes${path}`, method, headers: body === undefined ? {} : { 'content-type': 'application/json' } })
    let status
    app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
  })
  return { request, events }
}

test('process dates validate real calendar days, ordering, required fields and machine IDs', () => {
  assert.deepEqual(validateProcess(input), { machineId: 1, rentalDate: input.rentalDate, endDate: input.endDate })
  for (const invalid of [null, [], {}, { ...input, rentalDate: '2026-02-29' }, { ...input, endDate: '2026-11-18' }, { ...input, endDate: '' }, { ...input, rentalDate: '2026-13-01' }, { ...input, machineId: '1 OR 1=1' }]) {
    assert.throws(() => validateProcess(invalid), { status: 400 })
  }
  assert.doesNotThrow(() => validateProcess({ ...input, rentalDate: '2028-02-29', endDate: '2028-02-29' }))
})

test('process API saves a server-generated UUID and returns linked machine details and dates', async () => {
  const { request, events } = fixture()
  const result = await request('', 'POST', { ...input, id, createdAt: 'forged' })
  assert.equal(result.status, 201)
  assert.notEqual(result.body.data.id, id)
  assert.equal(result.body.data.machineId, 'M-1001')
  assert.equal(result.body.data.machine.tesNo, 'TES0001')
  assert.equal(result.body.data.machine.unitNo, 'UNIT001')
  assert.equal(result.body.data.rentalDate, input.rentalDate)
  assert.equal(result.body.data.createdAt, '2026-11-19T09:00:00.000Z')
  assert.deepEqual(events, ['begin', 'commit', 'release'])
  assert.equal((await request()).body.data.length, 1)
  assert.equal((await request(`/${result.body.data.id}`)).status, 200)
})

test('process editing preserves the UUID and creation time', async () => {
  const { request } = fixture()
  const result = await request(`/${id}`, 'PUT', input)
  assert.equal(result.status, 200)
  assert.equal(result.body.data.id, id)
  assert.equal(result.body.data.createdAt, '2026-11-19T09:00:00.000Z')
})

test('missing or deleted machines and missing processes roll back without saving', async () => {
  const unavailable = fixture({ missingMachine: true })
  assert.equal((await unavailable.request('', 'POST', input)).status, 400)
  assert.deepEqual(unavailable.events, ['begin', 'rollback', 'release'])
  const missing = fixture({ missingProcess: true })
  assert.equal((await missing.request(`/${id}`, 'PUT', input)).status, 404)
  assert.deepEqual(missing.events, ['begin', 'rollback', 'release'])
  assert.equal((await missing.request(`/${id}`)).status, 404)
})

test('invalid process requests stop before SQL and the schema enforces machine relationships', async () => {
  const { request, events } = fixture()
  assert.equal((await request('/invalid')).status, 400)
  assert.equal((await request('', 'POST', {})).status, 400)
  assert.equal((await request(`/${id}`, 'DELETE')).status, 405)
  assert.deepEqual(events, [])
  let schema
  await initializeProcessSchema({ execute: async (sql) => {
    if (sql.startsWith('SHOW COLUMNS')) return [[{ Field: 'end_date' }]]
    schema = sql
    return [[]]
  } })
  assert.match(schema, /id CHAR\(36\) NOT NULL PRIMARY KEY/)
  assert.match(schema, /FOREIGN KEY \(machine_id\) REFERENCES machines\(id\) ON DELETE RESTRICT/)
})

test('process startup migrates legacy return dates and leaves current tables unchanged', async () => {
  for (const [columns, expected] of [
    [['id', 'rental_date', 'return_date'], 'ALTER TABLE processes RENAME COLUMN return_date TO end_date'],
    [['id', 'rental_date'], 'ALTER TABLE processes ADD COLUMN end_date DATE NULL'],
    [['id', 'rental_date', 'end_date'], undefined],
  ]) {
    const alterations = []
    await initializeProcessSchema({ execute: async (sql) => {
      if (sql.startsWith('SHOW COLUMNS')) return [columns.map((Field) => ({ Field }))]
      if (sql.startsWith('ALTER TABLE')) alterations.push(sql)
      return [[]]
    } })
    assert.deepEqual(alterations, expected ? [expected] : [])
  }
})
