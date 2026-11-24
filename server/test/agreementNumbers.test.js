import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { createAgreementRepository } from '../src/repositories/agreementRepository.js'
import { initializeAgreementSchema } from '../src/database/agreementSchema.js'

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  sqlite.exec(`CREATE TABLE agreement_counter (id INTEGER PRIMARY KEY, next_number INTEGER NOT NULL);
    INSERT INTO agreement_counter VALUES (1, 1);
    CREATE TABLE agreement_numbers (request_id TEXT PRIMARY KEY, number INTEGER NOT NULL UNIQUE, kind TEXT NOT NULL);`)
  let queue = Promise.resolve()
  const db = { async getConnection() {
    let unlock
    return {
      async beginTransaction() {
        const previous = queue
        queue = new Promise((resolve) => { unlock = resolve })
        await previous
        sqlite.exec('BEGIN')
      },
      async execute(sql, params = []) {
        const query = sql.replaceAll(' FOR UPDATE', '')
        const statement = sqlite.prepare(query)
        return [query.startsWith('SELECT') ? statement.all(...params) : statement.run(...params)]
      },
      async commit() { sqlite.exec('COMMIT') },
      async rollback() { sqlite.exec('ROLLBACK') },
      release() { unlock?.() },
    }
  } }
  return { sqlite, db, repository: createAgreementRepository(db) }
}

test('agreement numbers start at 00001, share one sequence across kinds, and survive repository recreation', async (t) => {
  const { repository, db } = fixture(t)
  assert.equal(await repository.reserveNumber(randomUUID(), 'rental'), '00001')
  assert.equal(await repository.reserveNumber(randomUUID(), 'return'), '00002')
  assert.equal(await createAgreementRepository(db).reserveNumber(randomUUID(), 'rental'), '00003')
})

test('concurrent new agreements get unique sequential numbers and retries keep the same number', async (t) => {
  const { repository, sqlite } = fixture(t)
  const numbers = await Promise.all(Array.from({ length: 20 }, () => repository.reserveNumber(randomUUID(), 'rental')))
  assert.deepEqual(numbers, Array.from({ length: 20 }, (_, index) => String(index + 1).padStart(5, '0')))
  const requestId = randomUUID()
  const retries = await Promise.all(Array.from({ length: 10 }, () => repository.reserveNumber(requestId, 'rental')))
  assert.deepEqual([...new Set(retries)], ['00021'])
  assert.equal(sqlite.prepare('SELECT next_number FROM agreement_counter').get().next_number, 22)
  await assert.rejects(repository.reserveNumber(requestId, 'return'), { status: 409 })
})

test('failed allocations roll back both reservation and counter', async (t) => {
  const { repository, sqlite } = fixture(t)
  sqlite.exec("CREATE TRIGGER fail_counter BEFORE UPDATE ON agreement_counter BEGIN SELECT RAISE(ABORT, 'failure'); END")
  const requestId = randomUUID()
  await assert.rejects(repository.reserveNumber(requestId, 'rental'))
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM agreement_numbers').get().count, 0)
  sqlite.exec('DROP TRIGGER fail_counter')
  assert.equal(await repository.reserveNumber(requestId, 'rental'), '00001')
})

test('number endpoint requires login, validates requests and returns formatted numbers', async (t) => {
  const { db } = fixture(t)
  let loggedIn = true
  const app = createApp(db, { authenticate: async () => {
    if (!loggedIn) throw Object.assign(new Error('Please sign in.'), { status: 401 })
    return { id: 'employee' }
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
  assert.deepEqual(await request(input), { status: 200, body: { data: { number: '00001' } } })
  assert.equal((await request(input)).body.data.number, '00001')
  assert.equal((await request(input, 'GET')).status, 405)
  loggedIn = false
  assert.equal((await request(input)).status, 401)
})

test('number schema seeds a single persistent counter without resetting existing numbers', async () => {
  const queries = []
  await initializeAgreementSchema({ async execute(sql) { queries.push(sql); return [[]] } })
  assert.match(queries[0], /CREATE TABLE IF NOT EXISTS agreement_counter/)
  assert.equal(queries[1], 'INSERT IGNORE INTO agreement_counter (id, next_number) VALUES (1, 1)')
  assert.match(queries[2], /number BIGINT UNSIGNED NOT NULL UNIQUE/)
})
