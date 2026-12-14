import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { DEFAULT_PERMISSIONS } from '../../src/utils/permissions.js'
import { createAgreementRepository } from '../src/repositories/agreementRepository.js'
import { initializeAgreementSchema } from '../src/database/agreementSchema.js'
import { initializeAgreementReportSchema } from '../src/database/agreementReportSchema.js'
import { createAgreementReportRepository } from '../src/repositories/agreementReportRepository.js'

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:')
  // Match the MySQL JSON containment used to find a process inside saved item snapshots.
  sqlite.function('JSON_CONTAINS', (source, candidate, path) => {
    assert.equal(path, '$.items')
    const processId = JSON.parse(candidate)[0].process.id
    return Number(JSON.parse(source).items.some((item) => item.process?.id === processId))
  })
  sqlite.function('JSON_UNQUOTE', (value) => value)
  t.after(() => sqlite.close())
  sqlite.exec(`CREATE TABLE agreements (id TEXT PRIMARY KEY, kind TEXT NOT NULL, number TEXT NOT NULL, snapshot TEXT NOT NULL,
      created_by TEXT NOT NULL, updated_by TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(kind, number));
    CREATE TABLE agreement_defaults (kind TEXT PRIMARY KEY, configuration TEXT NOT NULL, updated_by TEXT NOT NULL);`)
  sqlite.exec(`CREATE TABLE return_agreements (id TEXT PRIMARY KEY, kind TEXT NOT NULL, number TEXT NOT NULL, snapshot TEXT NOT NULL,
    created_by TEXT NOT NULL, updated_by TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(kind, number))`)
  sqlite.exec(`CREATE TABLE agreement_reports (id TEXT PRIMARY KEY, kind TEXT NOT NULL, number TEXT NOT NULL,
    snapshot TEXT NOT NULL, process_ids TEXT, created_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT, updated_by TEXT, deleted_at TEXT, deleted_by TEXT)`)
  sqlite.exec('CREATE TABLE process_reports (id TEXT PRIMARY KEY, process_label TEXT)')
  const defaultsUpsert = (sql) => sql.replace(
    'ON DUPLICATE KEY UPDATE configuration = VALUES(configuration), updated_by = VALUES(updated_by)',
    'ON CONFLICT(kind) DO UPDATE SET configuration = excluded.configuration, updated_by = excluded.updated_by',
  )
  let queue = Promise.resolve()
  const db = {
    async execute(sql, params = []) {
      const statement = sqlite.prepare(defaultsUpsert(sql))
      return [sql.startsWith('SELECT') ? statement.all(...params) : statement.run(...params)]
    },
    async getConnection() {
    let unlock
    let lockName
    return {
      async beginTransaction() { sqlite.exec('BEGIN') },
      async execute(sql, params = []) {
        assert.doesNotMatch(sql, /\bSHA1\s*\(/i)
        if (sql === 'SELECT DATABASE() AS database_name') return [[{ database_name: 'rentalapp' }]]
        if (sql.includes('GET_LOCK(')) {
          assert.equal(params.length, 1)
          assert.match(params[0], /^rentalapp\.agreement\.[a-f0-9]{40}$/)
          assert.ok(Buffer.byteLength(params[0]) <= 64)
          lockName = params[0]
          const previous = queue
          queue = new Promise((resolve) => { unlock = resolve })
          await previous
          return [[{ acquired: 1 }]]
        }
        if (sql.includes('RELEASE_LOCK(')) {
          assert.deepEqual(params, [lockName])
          unlock?.()
          unlock = null
          return [[{ released: 1 }]]
        }
        const query = defaultsUpsert(sql.replaceAll(' FOR UPDATE', '').replaceAll('CURRENT_TIMESTAMP(3)', 'CURRENT_TIMESTAMP'))
        const statement = sqlite.prepare(query)
        try {
          return [query.startsWith('SELECT') ? statement.all(...params) : statement.run(...params)]
        } catch (error) {
          // Match mysql2's duplicate-key code for the SQLite-backed fixture.
          if (error.message.includes('UNIQUE constraint failed')) error.code = 'ER_DUP_ENTRY'
          throw error
        }
      },
      async commit() { sqlite.exec('COMMIT') },
      async rollback() { sqlite.exec('ROLLBACK') },
      release() { unlock?.() },
    }
  } }
  return { sqlite, db, repository: createAgreementRepository(db) }
}

const autoSnapshot = { values: { no: '00001' }, items: [] }

test('defaults persist only reusable fields and owner details, independent of agreement snapshots', async (t) => {
  const { repository, db } = fixture(t)
  const snapshot = {
    values: { no: '00001', customer: 'Private customer', deposit: '500' },
    header: { name: 'Owner company', title: 'Rental', terms: 'Payment terms', customer: 'Must not copy' },
    template: [{ id: 'hirer', title: 'Hirer', place: 'card', values: { customer: 'Must not copy' }, fields: [
      { id: 'custom-note', label: 'Note', type: 'text', lines: 3, value: 'Private note' },
    ] }],
    items: [{ unit: 'PRIVATE-UNIT' }], machines: [{ unitNo: 'PRIVATE-UNIT' }],
  }
  assert.equal(await repository.defaults('rental'), null)
  const id = randomUUID()
  await repository.save(id, 'rental', snapshot, 'employee', false, true)
  const expected = {
    header: { name: 'Owner company', title: 'Rental', terms: 'Payment terms' },
    template: [{ id: 'hirer', title: 'Hirer', place: 'card', fields: [
      { id: 'custom-note', label: 'Note', type: 'text', lines: 3 },
    ] }],
  }
  // A new repository represents loading the defaults in another session.
  assert.deepEqual(await createAgreementRepository(db).defaults('rental'), expected)
  assert.equal(await repository.defaults('return'), null)
  assert.deepEqual((await repository.get(id)).snapshot, snapshot)
  const changed = { ...snapshot, header: { name: 'Updated owner' } }
  await repository.save(id, 'rental', changed, 'employee')
  assert.deepEqual(await repository.defaults('rental'), expected)
  await repository.save(id, 'rental', changed, 'employee', false, true)
  assert.deepEqual((await repository.defaults('rental')).header, { name: 'Updated owner' })
})

test('the defaults endpoint saves a layout without creating or numbering an agreement', async (t) => {
  const { db, sqlite } = fixture(t)
  let permissions = { rentalAgreement: ['view', 'create'], returnAgreement: 'view' }
  const app = createApp(db, { authenticate: async () => ({ id: 'employee-1', permissions }) })
  const request = (kind, method = 'GET', body) => new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(req, { url: `/api/agreements/defaults/${kind}`, method, headers: { 'content-type': 'application/json' } })
    let status
    app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
  })
  const field = { id: 'custom-note', label: 'Note', type: 'text', lines: 3 }
  const section = { id: 'hirer', title: 'Hirer', place: 'card' }
  const configuration = {
    header: { name: 'Owner company' },
    template: [{ ...section, fields: [{ ...field, value: 'Private note' }] }],
  }
  assert.equal((await request('rental', 'PUT', configuration)).status, 403)
  permissions = { rentalAgreement: ['view', 'create', 'edit'], returnAgreement: ['view', 'edit'] }
  assert.equal((await request('rental', 'PUT', { header: {} })).status, 400)
  assert.equal((await request('rental', 'PUT', configuration)).status, 200)
  assert.equal((await request('rental', 'PUT', { ...configuration, header: { name: 'New owner' } })).status, 200)
  assert.deepEqual((await request('rental')).body.data, {
    header: { name: 'New owner' }, template: [{ ...section, fields: [field] }],
  })
  assert.equal((await request('return')).body.data, null)
  const returnDefaults = {
    header: { name: 'Return owner' },
    template: [{ ...section, fields: [{ ...field, id: 'custom-return-note', label: 'Return note' }] }],
  }
  assert.equal((await request('return', 'PUT', returnDefaults)).status, 200)
  assert.deepEqual((await request('return')).body.data, returnDefaults)
  assert.deepEqual((await request('rental')).body.data, {
    header: { name: 'New owner' }, template: [{ ...section, fields: [field] }],
  })
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM agreements').get().count, 0)
})

test('failure saving defaults rolls back the agreement too', async (t) => {
  const { repository, db, sqlite } = fixture(t)
  const getConnection = db.getConnection.bind(db)
  db.getConnection = async () => {
    const connection = await getConnection()
    const execute = connection.execute.bind(connection)
    connection.execute = (sql, params) => {
      if (sql.includes('INSERT INTO agreement_defaults')) throw Object.assign(new Error('Defaults unavailable'), { status: 503 })
      return execute(sql, params)
    }
    return connection
  }
  await assert.rejects(repository.save(randomUUID(), 'rental', {
    ...autoSnapshot, header: {}, template: [],
  }, 'employee', false, true), { status: 503 })
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM agreements').get().count, 0)
})

test('a busy save lock rejects before starting a transaction or changing agreements', async () => {
  let released = false
  const repository = createAgreementRepository({ async getConnection() {
    return {
      async execute(sql) {
        if (sql === 'SELECT DATABASE() AS database_name') return [[{ database_name: 'rentalapp' }]]
        assert.match(sql, /GET_LOCK/)
        return [[{ acquired: 0 }]]
      },
      async beginTransaction() { assert.fail('Must acquire lock first') },
      async rollback() { assert.fail('No transaction was started') },
      release() { released = true },
    }
  } })
  await assert.rejects(repository.save(randomUUID(), 'rental', autoSnapshot, 'employee', true), { status: 503 })
  assert.equal(released, true)
})

test('a failed lock release destroys the connection without undoing a successful save', async (t) => {
  const { db, repository } = fixture(t)
  const original = db.getConnection.bind(db)
  let destroyed = false
  db.getConnection = async () => {
    const connection = await original()
    const execute = connection.execute.bind(connection)
    connection.execute = async (sql, params) => {
      if (sql.includes('RELEASE_LOCK')) throw new Error('Connection failed')
      return execute(sql, params)
    }
    const release = connection.release.bind(connection)
    connection.destroy = () => { destroyed = true; release() }
    return connection
  }
  const saved = await repository.save(randomUUID(), 'rental', autoSnapshot, 'employee', true)
  assert.equal(destroyed, true)
  assert.equal((await repository.get(saved.id)).number, '00001')
})

test('Add uses saved numbers only without helper tables or consuming previews', async (t) => {
  const { repository, sqlite } = fixture(t)
  for (let i = 0; i < 5; i++) {
    assert.equal(await repository.nextNumber(), '00001')
    assert.equal(await repository.reserveNumber(randomUUID(), 'rental'), '00001')
  }
  const id = randomUUID()
  assert.equal((await repository.save(id, 'rental', autoSnapshot, 'employee', true)).number, '00001')
  for (let i = 0; i < 5; i++) {
    assert.equal((await repository.get(id)).number, '00001')
    assert.equal(await repository.nextNumber(), '00002')
  }
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name IN ('agreement_counter', 'agreement_numbers')").get().count, 0)
})

test('concurrent saves use consecutive numbers and repeated saves keep the original number', async (t) => {
  const { repository, sqlite, db } = fixture(t)
  const saved = await Promise.all(Array.from({ length: 20 }, () => repository.save(randomUUID(), 'rental', autoSnapshot, 'employee', true)))
  assert.deepEqual(saved.map((row) => row.number), Array.from({ length: 20 }, (_, index) => String(index + 1).padStart(5, '0')))
  const id = randomUUID()
  const retries = await Promise.all(Array.from({ length: 10 }, () => repository.save(id, 'return', autoSnapshot, 'employee', true)))
  assert.deepEqual([...new Set(retries.map((row) => row.number))], ['00021'])
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM agreements').get().count, 20)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM return_agreements').get().count, 1)
  assert.equal(await createAgreementRepository(db).nextNumber(), '00022')
  await assert.rejects(repository.save(id, 'rental', autoSnapshot, 'employee', true), { status: 409 })
})

test('failed saves consume no numbers and manual numeric numbers determine the next Add', async (t) => {
  const { repository, sqlite } = fixture(t)
  const id = randomUUID()
  sqlite.exec("CREATE TRIGGER fail_save BEFORE INSERT ON agreements BEGIN SELECT RAISE(ABORT, 'failure'); END")
  await assert.rejects(repository.save(id, 'rental', autoSnapshot, 'employee', true))
  assert.equal(await repository.nextNumber(), '00001')
  sqlite.exec('DROP TRIGGER fail_save')
  await repository.save(id, 'rental', { values: { no: '00050' } }, 'employee')
  assert.equal(await repository.nextNumber(), '00051')
  await repository.save(randomUUID(), 'return', { values: { no: 'CUSTOM-99' } }, 'employee')
  assert.equal(await repository.nextNumber(), '00051')
  assert.equal((await repository.save(randomUUID(), 'rental', autoSnapshot, 'employee', true)).number, '00051')
  assert.equal(await repository.nextNumber(), '00052')
})

test('Rental and Return Agreements share unique numbers and deleted numbers stay reserved', async (t) => {
  const { db, repository } = fixture(t)
  const reports = createAgreementReportRepository(db)
  const rentalId = randomUUID()
  const returnId = randomUUID()
  const save = (id, kind, no) => repository.save(id, kind, { ...autoSnapshot, values: { no } }, 'employee')

  await save(rentalId, 'rental', 'R-001')
  await assert.rejects(save(returnId, 'return', 'r-001'), { status: 409, fields: { agreementNumber: 'agreement.numberDuplicate' } })
  await save(returnId, 'return', '00020')
  await save(returnId, 'return', '00020')
  await assert.rejects(save(rentalId, 'rental', '00020'), { status: 409 })
  await reports.remove(rentalId, { id: 'employee', name: 'Employee' })
  await reports.remove(returnId, { id: 'employee', name: 'Employee' })
  await assert.rejects(save(randomUUID(), 'return', 'R-001'), { status: 409 })
  await assert.rejects(save(randomUUID(), 'rental', '00020'), { status: 409 })
  assert.equal(await repository.nextNumber(), '00021')
  assert.equal((await repository.save(randomUUID(), 'return', autoSnapshot, 'employee', true)).number, '00021')

  const competing = await Promise.allSettled(['rental', 'return'].map((kind) => save(randomUUID(), kind, 'MANUAL-RACE')))
  assert.equal(competing.filter(({ status }) => status === 'fulfilled').length, 1)
  assert.equal(competing.find(({ status }) => status === 'rejected').reason.status, 409)
})

test('number endpoint requires login, validates requests and returns formatted numbers', async (t) => {
  const { db } = fixture(t)
  let loggedIn = true
  const app = createApp(db, { authenticate: async () => {
    if (!loggedIn) throw Object.assign(new Error('Please sign in.'), { status: 401 })
    return { id: 'employee', permissions: DEFAULT_PERMISSIONS }
  } })
  const request = (body, method = 'POST') => new Promise((resolve) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))])
    Object.assign(req, { url: '/api/agreements/number', method, headers: { 'content-type': 'application/json' } })
    let status
    app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
  })
  for (const body of [null, {}, { requestId: 'invalid', kind: 'rental' }, { requestId: randomUUID(), kind: 'other' }]) {
    assert.equal((await request(body)).status, 400)
  }
  const input = { requestId: randomUUID(), kind: 'rental' }
  assert.deepEqual(await request(input, 'GET'), { status: 200, body: { data: { number: '00001' } } })
  assert.deepEqual(await request(input, 'GET'), { status: 200, body: { data: { number: '00001' } } })
  assert.deepEqual(await request(input), { status: 200, body: { data: { number: '00001' } } })
  assert.equal((await request(input)).body.data.number, '00001')
  assert.deepEqual(await request(input, 'GET'), { status: 200, body: { data: { number: '00001' } } })
  assert.equal((await request(input, 'DELETE')).status, 405)
  loggedIn = false
  assert.equal((await request(input)).status, 401)
  assert.equal((await request(input, 'GET')).status, 401)
})

test('agreement schema retains saved documents and removes obsolete helper tables on restart', async () => {
  const queries = []
  await initializeAgreementSchema({ async execute(sql) { queries.push(sql); return [[]] } })
  assert.match(queries[0], /CREATE TABLE IF NOT EXISTS agreement_defaults/)
  assert.match(queries[1], /CREATE TABLE IF NOT EXISTS agreements/)
  assert.equal(queries[2], 'CREATE TABLE IF NOT EXISTS return_agreements LIKE agreements')
  assert.equal(queries[3], "SELECT id FROM agreements WHERE kind = 'return' LIMIT 1")
  assert.deepEqual(queries.slice(4), ['DROP TABLE IF EXISTS agreement_numbers', 'DROP TABLE IF EXISTS agreement_counter'])
})

test('return documents save and update only in their own table and retain process links', async (t) => {
  const { repository, sqlite } = fixture(t)
  const rentalId = randomUUID()
  const returnId = randomUUID()
  const snapshot = { ...autoSnapshot, items: [{ process: { id: 'process-1' } }] }
  await repository.save(rentalId, 'rental', snapshot, 'owner')
  await repository.save(returnId, 'return', { ...snapshot, values: { no: '00002' } }, 'employee-1')
  await repository.save(returnId, 'return', { ...snapshot, values: { no: 'RETURN-UPDATED' } }, 'employee-2')
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM agreements').get().count, 1)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM agreements WHERE id = ?').get(returnId).count, 0)
  assert.deepEqual({ ...sqlite.prepare('SELECT kind, number, created_by, updated_by FROM return_agreements WHERE id = ?').get(returnId) },
    { kind: 'return', number: 'RETURN-UPDATED', created_by: 'employee-1', updated_by: 'employee-2' })
  assert.deepEqual((await repository.get(returnId)).snapshot.values, { no: 'RETURN-UPDATED' })
  assert.deepEqual(new Set((await repository.forProcess('process-1')).map((row) => row.id)), new Set([rentalId, returnId]))
  await assert.rejects(repository.save(randomUUID(), 'return', { ...snapshot, values: { no: 'RETURN-UPDATED' } }, 'employee'), { status: 409 })
  assert.equal((await repository.get(rentalId)).number, '00001')
})

function migrationDatabase(db) {
  return {
    getConnection: () => db.getConnection(),
    execute: (sql, params) => {
      if (/^(CREATE TABLE|DROP TABLE)/.test(sql)) return Promise.resolve([[]])
      if (sql === 'SHOW COLUMNS FROM agreement_reports') {
        return db.execute('SELECT name AS Field FROM pragma_table_info(\'agreement_reports\')')
      }
      return db.execute(sql, params)
    },
  }
}

test('legacy return documents move atomically with IDs, snapshots, audit fields and dates preserved; restart is a no-op', async (t) => {
  const { repository, sqlite, db } = fixture(t)
  const rentalId = randomUUID()
  const returnId = randomUUID()
  await repository.save(rentalId, 'rental', autoSnapshot, 'owner')
  const snapshot = { ...autoSnapshot, items: [{ process: { id: 'process-1' } }] }
  sqlite.prepare(`INSERT INTO agreements (id, kind, number, snapshot, created_by, updated_by, created_at, updated_at)
    VALUES (?, 'return', '00002', ?, 'employee-1', 'employee-2', '2026-11-20 01:02:03', '2026-11-21 04:05:06')`).run(returnId, JSON.stringify(snapshot))
  const before = { ...sqlite.prepare('SELECT * FROM agreements WHERE id = ?').get(returnId) }
  await initializeAgreementSchema(migrationDatabase(db))
  assert.deepEqual({ ...sqlite.prepare('SELECT * FROM return_agreements WHERE id = ?').get(returnId) }, before)
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM agreements WHERE kind = 'return'").get().count, 0)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM agreements').get().count, 1)
  assert.deepEqual((await repository.get(returnId)).snapshot, snapshot)
  assert.equal((await repository.forProcess('process-1'))[0].id, returnId)
  await initializeAgreementSchema(migrationDatabase(db))
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM return_agreements').get().count, 1)
})

test('a migration copy conflict preserves original return documents and existing destination data', async (t) => {
  const { repository, sqlite, db } = fixture(t)
  const id = randomUUID()
  await repository.save(id, 'return', autoSnapshot, 'employee')
  sqlite.prepare("INSERT INTO agreements (id, kind, number, snapshot, created_by, updated_by) VALUES (?, 'return', '00001', '{}', 'legacy', 'legacy')").run(id)
  await assert.rejects(initializeAgreementSchema(migrationDatabase(db)))
  assert.equal(sqlite.prepare('SELECT created_by FROM agreements WHERE id = ?').get(id).created_by, 'legacy')
  assert.equal(sqlite.prepare('SELECT created_by FROM return_agreements WHERE id = ?').get(id).created_by, 'employee')
})

test('saved agreements round-trip all fields and snapshots; repeat saves update one record', async (t) => {
  const { repository, db, sqlite } = fixture(t)
  const id = randomUUID()
  const snapshot = {
    version: 1,
    values: { no: 'CUSTOM-001', customer: '客户公司', pic: 'Jane', telNo: '0123456789',
      deposit: '1,500.00', signHirerName: '签名人', 'custom-note': 'Custom value' },
    header: { name: 'Owner', title: 'Rental Agreement', terms: 'Original terms' },
    template: [{ id: 'hirer', fields: [{ id: 'custom-note', label: 'Custom Label', type: 'text' }] }],
    items: [{ id: 'line-1', unit: 'UNIT-1', rate: '800', qty: '2', per: 'month', process: { id: 'process-1' } }],
    machines: [{ id: 'machine-1', unitNo: 'UNIT-1', serialNo: 'SN-1', frpValue: 5000 }],
    totals: { rental: 1600, total: 3100 },
  }
  assert.equal(await repository.get(id), null)
  await repository.reserveNumber(id, 'rental')
  await repository.save(id, 'rental', snapshot, 'employee-1')
  assert.deepEqual((await createAgreementRepository(db).get(id)).snapshot, snapshot)
  snapshot.values.pic = 'Updated PIC'
  snapshot.header.name = 'Updated owner'
  snapshot.header.terms = 'Updated terms'
  snapshot.items[0].rate = '950.00'
  snapshot.template[0].fields[0].label = 'Updated custom label'
  await repository.save(id, 'rental', snapshot, 'employee-2')
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM agreements').get().count, 1)
  assert.equal((await repository.get(id)).snapshot.values.pic, 'Updated PIC')
  assert.deepEqual((await repository.get(id)).snapshot, snapshot)
  assert.equal((await repository.get(id)).number, 'CUSTOM-001')
  assert.deepEqual({ ...sqlite.prepare('SELECT created_by, updated_by FROM agreements').get() },
    { created_by: 'employee-1', updated_by: 'employee-2' })
  await assert.rejects(repository.save(id, 'return', snapshot, 'employee-1'), { status: 409 })
  sqlite.exec("CREATE TRIGGER fail_save BEFORE UPDATE ON agreements BEGIN SELECT RAISE(ABORT, 'failure'); END")
  await assert.rejects(repository.save(id, 'rental', { ...snapshot, values: { no: 'FAILED' } }, 'employee-3'))
  assert.equal((await repository.get(id)).snapshot.values.no, 'CUSTOM-001')
})

test('agreement save and load endpoints authenticate, validate and accept full documents above 16 KB', async (t) => {
  const { db } = fixture(t)
  let loggedIn = true
  const app = createApp(db, { authenticate: async () => {
    if (!loggedIn) throw Object.assign(new Error('Please sign in.'), { status: 401 })
    return { id: 'employee-1', permissions: DEFAULT_PERMISSIONS }
  } })
  const request = (path, method, body) => new Promise((resolve) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(req, { url: path, method, headers: { 'content-type': 'application/json' } })
    let status
    app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
  })
  const id = randomUUID()
  const path = `/api/agreements/${id}`
  const snapshot = { values: { no: '00001', hireFrom: '2026-11-20', hireTo: '2026-11-23', notes: '文'.repeat(10000) }, header: {}, template: [], items: [{ rate: '0.00' }], machines: [] }
  assert.equal((await request('/api/agreements/number', 'POST', { requestId: id, kind: 'return' })).status, 200)
  for (const body of [null, {}, { kind: 'return', snapshot: {} }, { kind: 'other', snapshot },
    { kind: 'return', snapshot: { ...snapshot, values: { no: '' } } }]) {
    assert.equal((await request(path, 'PUT', body)).status, 400)
  }
  for (const dates of [{ hireFrom: '' }, { hireTo: '' }, { hireTo: '2026-11-19' }]) {
    assert.equal((await request(path, 'PUT', { kind: 'return', snapshot: { ...snapshot, values: { ...snapshot.values, ...dates } } })).status, 400)
  }
  for (const rate of [undefined, null, '', ' ', ',', 'abc', '-1']) {
    const rejected = await request(path, 'PUT', {
      kind: 'return', snapshot: { ...snapshot, items: [...snapshot.items, { rate }] },
    })
    assert.equal(rejected.status, 400)
    assert.match(rejected.body.error, /equipment item 2/)
  }
  assert.equal((await request(path, 'PUT', { kind: 'return', snapshot })).status, 200)
  assert.deepEqual((await request(path, 'GET')).body.data.snapshot, snapshot)
  const editedReturn = { ...snapshot, values: { ...snapshot.values, customer: 'Updated customer' }, items: [{ rate: '20' }] }
  assert.equal((await request(path, 'PUT', { kind: 'return', snapshot: editedReturn })).status, 200)
  assert.deepEqual((await request(path, 'GET')).body.data.snapshot, editedReturn)
  const nextPath = `/api/agreements/${randomUUID()}`
  const rental = { ...snapshot, values: { ...snapshot.values, hireTo: '' } }
  assert.equal((await request(nextPath, 'PUT', { kind: 'rental', snapshot: { ...rental, values: { ...rental.values, hireFrom: '' } } })).status, 400)
  const saved = await request(nextPath, 'PUT', { kind: 'rental', snapshot: rental, autoNumber: true })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.data.number, '00002')
  assert.equal((await request(nextPath, 'GET')).body.data.snapshot.values.no, '00002')
  assert.equal((await request(nextPath, 'PUT', { kind: 'rental', snapshot, autoNumber: true })).status, 200)
  assert.equal((await request(nextPath, 'PUT', { kind: 'rental', snapshot, autoNumber: 'invalid' })).status, 400)
  assert.deepEqual((await request('/api/agreements/process-links', 'GET')).body.data, [])
  assert.equal((await request('/api/agreements/process-links', 'POST', {})).status, 405)
  assert.equal((await request(path, 'POST', {})).status, 405)
  assert.equal((await request(path, 'PUT', { kind: 'return', snapshot: { ...snapshot, huge: 'x'.repeat(1024 * 1024) } })).status, 413)
  loggedIn = false
  assert.equal((await request('/api/agreements/process-links', 'GET')).status, 401)
  assert.equal((await request(path, 'GET')).status, 401)
  assert.equal((await request(path, 'PUT', { kind: 'return', snapshot })).status, 401)
})

test('process agreement links include every saved rental and return, follow updates and exclude unrelated processes', async (t) => {
  const { db, repository } = fixture(t)
  const processId = randomUUID()
  const otherId = randomUUID()
  const snapshot = (number, processIds) => ({ values: { no: number }, header: {}, template: [], machines: [],
    items: processIds.map((id) => ({ id, process: { id }, unit: 'UNIT' })) })
  const rentalId = randomUUID()
  const returnId = randomUUID()
  const unrelatedId = randomUUID()
  // Reservations alone never appear as agreements.
  await repository.reserveNumber(randomUUID(), 'rental')
  assert.deepEqual(await repository.forProcess(processId), [])
  for (const [id, kind, number, ids] of [
    [rentalId, 'rental', 'MANUAL-123', [processId, otherId]],
    [returnId, 'return', '00002', [processId]],
    [unrelatedId, 'rental', '00003', [randomUUID()]],
  ]) {
    await repository.reserveNumber(id, kind)
    await repository.save(id, kind, snapshot(number, ids), 'employee-1')
  }
  const linked = await createAgreementRepository(db).forProcess(processId)
  assert.deepEqual(new Set(linked.map((row) => row.id)), new Set([rentalId, returnId]))
  assert.equal(linked.find((row) => row.id === rentalId).number, 'MANUAL-123')
  assert.deepEqual((await repository.forProcess(otherId)).map((row) => row.id), [rentalId])
  await repository.save(rentalId, 'rental', snapshot('RENAMED', [otherId]), 'employee-1')
  assert.deepEqual((await repository.forProcess(processId)).map((row) => row.id), [returnId])
  assert.equal((await repository.forProcess(otherId))[0].number, 'RENAMED')
  const links = await repository.processLinks()
  assert.deepEqual(links.filter((row) => row.processId === processId), [
    { processId, id: returnId, kind: 'return', number: '00002' },
  ])
  assert.deepEqual(links.filter((row) => row.processId === otherId), [
    { processId: otherId, id: rentalId, kind: 'rental', number: 'RENAMED' },
  ])
})

test('agreement reports persist both kinds, real totals and units, and the original creator across edits', async (t) => {
  const { db, repository } = fixture(t)
  const reports = createAgreementReportRepository(db)
  const rentalId = randomUUID()
  const returnId = randomUUID()
  const snapshot = { values: { no: '00001', customer: 'Real Company', hireFrom: '2026-11-20', hireTo: '2026-12-19' },
    items: [{ unit: 'UNIT-1' }, { unit: 'UNIT-2' }, { unit: 'UNIT-1' }], totals: { total: 0 } }
  await repository.save(rentalId, 'rental', snapshot, 'employee-1', false, false, { name: 'Creator' })
  await repository.save(returnId, 'return', { ...snapshot, values: { ...snapshot.values, no: '00002' }, totals: {} }, 'employee-1', false, false, { name: 'Creator' })
  await repository.save(rentalId, 'rental', { ...snapshot, values: { ...snapshot.values, customer: 'Updated Company' } }, 'employee-2', false, false, { name: 'Editor' })
  const rows = await createAgreementReportRepository(db).list()
  assert.equal(rows.length, 2)
  const rental = rows.find((row) => row.id === rentalId)
  assert.deepEqual(rental.createdBy, { id: 'employee-1', name: 'Creator' })
  assert.deepEqual(rental.updatedBy, { id: 'employee-2', name: 'Editor' })
  assert.ok(rental.updatedAt)
  assert.equal(rental.customer, 'Updated Company')
  assert.equal(rental.hireFrom, '2026-11-20')
  assert.equal(rental.hireTo, '2026-12-19')
  assert.deepEqual(rental.units, ['UNIT-1', 'UNIT-2'])
  assert.equal(rental.total, 0)
  assert.equal(rows.find((row) => row.id === returnId).total, null)
  assert.equal((await reports.list()).length, 2)
})

test('agreement reports store multiple user-facing process IDs and retain them after source deletion', async (t) => {
  const { db, sqlite, repository } = fixture(t)
  sqlite.prepare('INSERT INTO process_reports VALUES (?, ?)').run('legacy-process', 'CUSTOM/002')
  const snapshot = { ...autoSnapshot, items: [
    { process: { id: 'process-1', processNumber: '00123' } },
    { process: { id: 'legacy-process' } },
    { process: { id: 'process-1', processNumber: '00123' } },
  ] }
  const ids = [randomUUID(), randomUUID()]
  for (const [index, kind] of ['rental', 'return'].entries()) {
    await repository.save(ids[index], kind, { ...snapshot, values: { no: `0000${index + 1}` } }, 'employee')
    assert.deepEqual(JSON.parse(sqlite.prepare('SELECT process_ids FROM agreement_reports WHERE id = ?').get(ids[index]).process_ids), ['00123', 'CUSTOM/002'])
  }
  sqlite.exec('DELETE FROM process_reports')
  const reports = createAgreementReportRepository(db)
  await reports.remove(ids[0], { id: 'employee', name: 'Employee' })
  assert.ok((await reports.list()).every((row) => JSON.stringify(row.processIds) === JSON.stringify(['00123', 'CUSTOM/002'])))
  await repository.save(ids[1], 'return', { values: { no: '00002' }, items: [{ process: { id: 'process-2', processNumber: '00999' } }] }, 'employee')
  assert.deepEqual((await reports.list()).find((row) => row.id === ids[1]).processIds, ['00999'])
})

test('agreement report process ID migration backfills existing deleted reports only once', async (t) => {
  const { db, sqlite } = fixture(t)
  sqlite.exec('ALTER TABLE agreement_reports DROP COLUMN process_ids')
  sqlite.exec('CREATE TABLE employees (id TEXT PRIMARY KEY, name TEXT)')
  sqlite.prepare('INSERT INTO process_reports VALUES (?, ?)').run('process-1', 'USER-001')
  sqlite.prepare(`INSERT INTO agreement_reports (id, kind, number, snapshot, deleted_at)
    VALUES ('old', 'rental', '00001', ?, CURRENT_TIMESTAMP)`).run(JSON.stringify({ items: [{ process: { id: 'process-1' } }] }))
  await initializeAgreementReportSchema(migrationDatabase(db))
  assert.deepEqual((await createAgreementReportRepository(db).list())[0].processIds, ['USER-001'])
  sqlite.exec("UPDATE process_reports SET process_label = 'CHANGED'")
  await initializeAgreementReportSchema(migrationDatabase(db))
  assert.deepEqual((await createAgreementReportRepository(db).list())[0].processIds, ['USER-001'])
})

test('agreement report deletion removes the correct source and keeps its first authenticated audit after reload', async (t) => {
  const { db, repository, sqlite } = fixture(t)
  const reports = createAgreementReportRepository(db)
  const rentalId = randomUUID()
  const returnId = randomUUID()
  await repository.save(rentalId, 'rental', autoSnapshot, 'creator')
  await repository.save(returnId, 'return', autoSnapshot, 'creator', true)
  const deleted = await reports.remove(returnId, { id: 'employee-1', name: 'Actual employee' })
  assert.ok(deleted.deletedAt)
  assert.deepEqual(deleted.deletedBy, { id: 'employee-1', name: 'Actual employee' })
  assert.equal(await repository.get(returnId), null)
  assert.ok(await repository.get(rentalId))
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM return_agreements').get().count, 0)
  const repeated = await reports.remove(returnId, { id: 'employee-2', name: 'Later employee' })
  assert.deepEqual(repeated, deleted)
  assert.deepEqual((await createAgreementReportRepository(db).list()).find((row) => row.id === returnId), deleted)
  await assert.rejects(repository.save(returnId, 'return', autoSnapshot, 'employee-2'), { status: 409 })
  await reports.remove(rentalId, { id: 'employee-1', name: 'Actual employee' })
  assert.equal(await repository.get(rentalId), null)
  assert.equal((await reports.list()).length, 2)
})

test('agreement and report mutations roll back together on report failures', async (t) => {
  const { db, sqlite, repository } = fixture(t)
  sqlite.exec("CREATE TRIGGER fail_report BEFORE INSERT ON agreement_reports BEGIN SELECT RAISE(ABORT, 'report failure'); END")
  const id = randomUUID()
  await assert.rejects(repository.save(id, 'return', autoSnapshot, 'employee'))
  assert.equal(await repository.get(id), null)
  sqlite.exec('DROP TRIGGER fail_report')
  await repository.save(id, 'return', autoSnapshot, 'employee')
  sqlite.exec("CREATE TRIGGER fail_report BEFORE UPDATE ON agreement_reports BEGIN SELECT RAISE(ABORT, 'report failure'); END")
  await assert.rejects(createAgreementReportRepository(db).remove(id, { id: 'employee', name: 'Employee' }))
  assert.ok(await repository.get(id))
  assert.equal((await createAgreementReportRepository(db).list())[0].deletedAt, null)
})

test('agreement report startup backfills historical rental and return data once with employee names', async (t) => {
  const { sqlite, db } = fixture(t)
  sqlite.exec("CREATE TABLE employees (id TEXT PRIMARY KEY, name TEXT); INSERT INTO employees VALUES ('employee', 'Real creator')")
  for (const [table, kind] of [['agreements', 'rental'], ['return_agreements', 'return']]) {
    sqlite.prepare(`INSERT INTO ${table} (id, kind, number, snapshot, created_by, updated_by, created_at)
      VALUES (?, ?, 'OLD-001', ?, 'employee', 'employee', '2026-11-20 01:02:03')`).run(randomUUID(), kind, JSON.stringify(autoSnapshot))
  }
  await initializeAgreementReportSchema(migrationDatabase(db))
  const before = await createAgreementReportRepository(db).list()
  assert.equal(before.length, 2)
  assert.deepEqual(new Set(before.map((row) => row.kind)), new Set(['rental', 'return']))
  assert.ok(before.every((row) => row.createdBy.name === 'Real creator' && row.createdAt === '2026-11-20 01:02:03'))
  await initializeAgreementReportSchema(migrationDatabase(db))
  assert.deepEqual(await createAgreementReportRepository(db).list(), before)
})

test('agreement reports allow authorized deletion and keep the audit record', async (t) => {
  const { db, repository } = fixture(t)
  const id = randomUUID()
  await repository.save(id, 'rental', autoSnapshot, 'creator')
  let authenticated = true
  let superAdmin = false
  const app = createApp(db, { authenticate: async () => {
    if (!authenticated) throw Object.assign(new Error('Sign in required.'), { status: 401 })
    return superAdmin ? { id: 'real-user', role: 'super_admin' }
      : { id: 'real-user', permissions: { ...DEFAULT_PERMISSIONS, rentalAgreement: 'view' } }
  } })
  const request = (path, method = 'GET', body) => new Promise((resolve) => {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : [])
    Object.assign(req, { url: path, method, headers: { 'content-type': 'application/json' } })
    let status
    app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
  })
  const path = `/api/agreement-reports/${id}`
  assert.equal((await request('/api/agreement-reports')).body.data.length, 1)
  assert.equal((await request(path)).body.data, null)
  assert.equal((await request('/api/agreement-reports', 'POST')).status, 405)
  assert.equal((await request(path, 'PUT')).status, 405)
  assert.equal((await request(path, 'DELETE')).status, 403)
  assert.equal((await request('/api/agreement-reports')).body.data[0].deletedAt, null)
  superAdmin = true
  assert.equal((await request(path, 'DELETE')).status, 200)
  const [deleted] = (await request('/api/agreement-reports')).body.data
  assert.ok(deleted.deletedAt)
  assert.equal(deleted.deletedBy.id, 'real-user')
  assert.deepEqual((await request(path)).body.data.snapshot, autoSnapshot)
  authenticated = false
  assert.equal((await request('/api/agreement-reports')).status, 401)
  assert.equal((await request(path, 'DELETE')).status, 401)
})

test('process agreement endpoint validates IDs and requires authentication', async (t) => {
  const { db } = fixture(t)
  let loggedIn = true
  const app = createApp(db, { processDebug: true, authenticate: async () => {
    if (!loggedIn) throw Object.assign(new Error('Please sign in.'), { status: 401 })
    return { id: 'employee-1', permissions: DEFAULT_PERMISSIONS }
  } })
  const request = (id, method = 'GET') => new Promise((resolve) => {
    const req = Readable.from([])
    Object.assign(req, { url: `/api/processes/${id}/agreements`, method, headers: {} })
    let status
    app.emit('request', req, { writeHead(code) { status = code }, end(data) { resolve({ status, body: JSON.parse(data) }) } })
  })
  assert.deepEqual(await request(randomUUID()), { status: 200, body: { data: [] } })
  assert.equal((await request('invalid')).status, 400)
  assert.equal((await request(randomUUID(), 'POST')).status, 405)
  loggedIn = false
  assert.equal((await request(randomUUID())).status, 401)
})
