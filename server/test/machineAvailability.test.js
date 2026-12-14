import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { createMachineRepository } from '../src/repositories/machineRepository.js'
import { createMachineService } from '../src/services/machineService.js'
import { initializeMachineSchema } from '../src/database/machineSchema.js'
import { createProcessRepository } from '../src/repositories/processRepository.js'

test('availability stays rented after the expected date until return confirmation, with future bookings and repairs preserved', async () => {
  const db = new DatabaseSync(':memory:')
  db.function('JSON_CONTAINS', (source, candidate, path) => {
    assert.equal(path, '$.items')
    const id = JSON.parse(candidate)[0].process.id
    return Number(JSON.parse(source).items.some((item) => item.process?.id === id))
  })
  try {
    db.exec(`CREATE TABLE machines (id INTEGER PRIMARY KEY, availability_override TEXT DEFAULT NULL, deleted_at TEXT);
      CREATE TABLE agreements (kind TEXT, snapshot TEXT);
      INSERT INTO agreements VALUES ('rental', '{"items":[{"process":{"id":1}},{"process":{"id":3}},{"process":{"id":7}}]}');
      CREATE TABLE processes (id INTEGER PRIMARY KEY, machine_id INTEGER, status TEXT, rental_date TEXT, end_date TEXT, returned_at TEXT DEFAULT NULL, updated_at TEXT, price DECIMAL(12,2));
      INSERT INTO machines (id) VALUES (1), (2), (3), (4), (5), (6);
      INSERT INTO processes (id, machine_id, status, rental_date, end_date) VALUES
        (1, 1, 'enable', '2026-11-20', '2026-12-19'),
        (2, 2, 'enable', '2026-11-21', '2026-12-20'),
        (3, 3, 'enable', '2026-10-20', '2026-11-19'),
        (4, 4, 'disable', '2026-11-20', '2026-12-19'),
        (5, 5, 'enable', '2026-10-21', '2026-11-20'),
        (6, 1, 'enable', '2027-01-01', '2027-01-31');`)
    const adapter = { async execute(sql, params = []) {
      // Execute the production CASE/EXISTS logic with a fixed Malaysia date.
      const query = sql.replaceAll('DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))', "'2026-11-20'")
        .replaceAll('CURRENT_TIMESTAMP(3)', "'2026-11-20 10:00:00'")
      if (query.startsWith('UPDATE')) return [{ affectedRows: db.prepare(query).run(...params).changes }]
      return [db.prepare(query).all(...params)]
    } }
    const repository = createMachineRepository(adapter)
    const processes = createProcessRepository(adapter)
    const states = Object.fromEntries((await repository.list()).map((m) => [m.id, m.availability]))
    assert.deepEqual(states, { 1: 'rented_out', 2: 'rented_out', 3: 'rented_out', 4: 'in_stock', 5: 'rented_out', 6: 'in_stock' })
    db.exec('UPDATE processes SET price = 100.25 WHERE id = 1; UPDATE processes SET price = 200.50 WHERE id = 6;')
    assert.equal((await repository.find(1)).rental_revenue, 300.75)
    assert.equal((await repository.find(2)).rental_revenue, 0)
    assert.equal(await processes.confirmReturn(3), 1)
    assert.equal(db.prepare('SELECT end_date FROM processes WHERE id = 3').get().end_date, '2026-11-20')
    assert.equal((await repository.find(3)).availability, 'in_stock')
    assert.equal(await processes.confirmReturn(2), 0)
    assert.equal(await processes.confirmReturn(4), 0)
    assert.equal(await processes.confirmReturn(999), 0)
    db.exec("UPDATE machines SET availability_override = 'checking' WHERE id = 1")
    assert.equal((await repository.find(1)).availability, 'checking')
    await assert.rejects(createMachineService(repository).remove(1), { status: 409, fields: { activeRental: true } })
    await processes.confirmReturn(1)
    assert.equal(db.prepare('SELECT end_date FROM processes WHERE id = 1').get().end_date, '2026-11-20')
    db.exec("UPDATE processes SET end_date = '2026-11-19' WHERE id = 1")
    await processes.confirmReturn(1)
    assert.equal(db.prepare('SELECT end_date FROM processes WHERE id = 1').get().end_date, '2026-11-19')
    assert.equal((await repository.find(1)).availability, 'checking')
    db.exec('UPDATE machines SET availability_override = NULL WHERE id = 1')
    assert.equal((await repository.find(1)).availability, 'rented_out')
    db.exec("UPDATE processes SET rental_date = '2026-11-20' WHERE machine_id = 2")
    assert.equal((await repository.find(2)).availability, 'rented_out')
    db.exec("INSERT INTO processes (id, machine_id, status, rental_date, end_date) VALUES (7, 6, 'enable', '2026-11-19', NULL)")
    assert.equal((await repository.find(6)).availability, 'rented_out')
    await processes.confirmReturn(7)
    assert.equal(db.prepare('SELECT end_date FROM processes WHERE id = 7').get().end_date, '2026-11-20')
    assert.equal((await repository.find(6)).availability, 'in_stock')
    await createMachineService(repository).remove(6)
    assert.equal(await repository.find(6), undefined)
  } finally { db.close() }
})

test('availability API validates manual states and returns rental state after clearing override', async () => {
  let state = null
  const service = createMachineService({
    async changeAvailability(id, value) { if (id !== 1) return 0; state = value; return 1 },
    async find(id) { if (id !== 1) return null; return { id: 1, availability_override: state, availability: state ?? 'rented_out' } },
  })
  for (const availability of ['checking', 'scrap', 'in_stock']) {
    assert.equal((await service.changeAvailability(1, { availability })).availability, availability === 'in_stock' ? 'rented_out' : availability)
  }
  for (const body of [null, {}, { availability: 'broken' }, { availability: 'pending' }, { availability: 'rented_out' }, { availability: true }]) {
    await assert.rejects(service.changeAvailability(1, body), (error) => error.status === 400)
  }
  await assert.rejects(service.changeAvailability(2, { availability: 'scrap' }), (error) => error.status === 404)
})

test('availability migration moves legacy broken machines to Checking only once', async () => {
  const columns = ['status', 'is_broken', 'purchase_date', 'tes_no_prefix']
  const queries = []
  const db = { async execute(sql) {
    if (sql.startsWith('SHOW COLUMNS')) return [columns.map((Field) => ({ Field }))]
    if (sql.startsWith('ALTER TABLE')) { queries.push(sql); columns.push('availability_override') }
    if (sql.startsWith('UPDATE')) queries.push(sql)
    return [[]]
  } }
  await initializeMachineSchema(db)
  await initializeMachineSchema(db)
  assert.deepEqual(queries, [
    "ALTER TABLE machines ADD COLUMN availability_override ENUM('checking', 'scrap') NULL DEFAULT NULL",
    "UPDATE machines SET availability_override = 'checking' WHERE is_broken = 1",
  ])
})
