import { PROCESS_SELECT as SELECT, processJson } from '../models/processModel.js'
import { deleteProcessWithReport } from './reportRepository.js'
import { formatProcessNumber } from '../utils/processNumbers.js'
import { updateRentalProcessPricing } from '../utils/agreementProcesses.js'
import { malaysiaDate } from '../../../src/utils/processAgreements.js'

async function confirmProcessReturn(connection, id) {
  const [result] = await connection.execute(`UPDATE processes SET
    end_date = CASE WHEN returned_at IS NULL THEN DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR)) ELSE end_date END,
    returned_at = COALESCE(returned_at, CURRENT_TIMESTAMP(3)),
    updated_at = CURRENT_TIMESTAMP(3)
    WHERE id = ? AND status = 'enable'
    AND rental_date <= DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))
    AND EXISTS (SELECT 1 FROM agreements a WHERE a.kind = 'rental'
      AND JSON_CONTAINS(a.snapshot, ?, '$.items'))`,
  [id, JSON.stringify([{ process: { id } }])])
  return result.affectedRows
}

async function nextProcessSequence(db, locking = false) {
  const [rows] = await db.execute(`SELECT process_label, process_number FROM process_reports${locking ? ' FOR UPDATE' : ''}`)
  // Deleted processes keep their reports and continue to reserve their IDs.
  const highest = rows.reduce((max, row) => {
    const label = row.process_label ?? formatProcessNumber(row.process_number)
    const match = /^P-(\d+)$/i.exec(label)
    const number = match ? BigInt(match[1]) : 0n
    return number > max ? number : max
  }, 0n)
  return highest + 1n
}

export function createProcessRepository(db) {
  async function lockMachine(connection, machineId) {
    const [rows] = await connection.execute(`SELECT id, availability_override FROM machines
      WHERE id = ? AND deleted_at IS NULL FOR UPDATE`, [machineId])
    return rows[0]
  }

  async function transaction(work) {
    const connection = await db.getConnection()
    try {
      await connection.beginTransaction()
      const result = await work(connection)
      await connection.commit()
      return result
    } catch (error) {
      await connection.rollback()
      if ((error.code === 'ER_DUP_ENTRY' && error.message?.includes('process_reports_label_unique')) || error.message?.includes('UNIQUE constraint failed: process_reports.process_label')) {
        throw Object.assign(new Error('This Process ID is already in use.'), { status: 409, fields: { processNumber: 'process.error.numberDuplicate' } })
      }
      throw error
    } finally { connection.release() }
  }

  async function saveProcess(connection, machine, id, values, editing, user, allocateLabel) {
    if (!machine) throw Object.assign(new Error('Please select an available machine.'), { status: 400, fields: { machineId: 'process.error.machine' } })
    if (machine.availability_override) throw Object.assign(new Error('This machine is unavailable for rental.'), { status: 409, fields: { machineId: 'process.error.machineConflict' } })
    let existingCustomerId = null
    if (editing) {
      const [rows] = await connection.execute('SELECT id, customer_id FROM processes WHERE id = ? FOR UPDATE', [id])
      if (!rows[0]) throw Object.assign(new Error('Process not found.'), { status: 404 })
      existingCustomerId = rows[0].customer_id
    }
    const [bookings] = await connection.execute(`SELECT id,
      DATE_FORMAT(rental_date, '%Y-%m-%d') AS rentalDate,
      DATE_FORMAT(end_date, '%Y-%m-%d') AS endDate,
      rental_time AS rentalTime, return_time AS returnTime
      FROM processes WHERE machine_id = ? AND status = 'enable' AND id <> ?
      AND returned_at IS NULL FOR UPDATE`, [values.machineId, id])
    if (bookings.length) {
      throw Object.assign(new Error('This machine has not been returned yet.'), { status: 409, fields: { machineId: 'process.error.machineConflict' } })
    }
    if (values.customerId) {
      const [customers] = await connection.execute('SELECT id, status, deleted_at FROM customers WHERE id = ? FOR UPDATE', [values.customerId])
      const customer = customers[0]
      if (!customer || (existingCustomerId !== values.customerId && (customer.status !== 'enable' || customer.deleted_at))) {
        throw Object.assign(new Error('Please select an enabled company.'), { status: 400, fields: { customerId: 'process.error.customer' } })
      }
    }
    if (editing) {
      await connection.execute('UPDATE processes SET machine_id = ?, rental_date = ?, end_date = ? WHERE id = ?', [values.machineId, values.rentalDate, values.endDate, id])
    } else {
      await connection.execute('INSERT INTO processes (id, machine_id, rental_date, end_date, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP(3))', [id, values.machineId, values.rentalDate, values.endDate])
    }
    if (values.rentalTime !== undefined || values.returnTime !== undefined) {
      await connection.execute('UPDATE processes SET rental_time = ?, return_time = ? WHERE id = ?', [values.rentalTime ?? null, values.returnTime ?? null, id])
    }
    if (values.pricing) await updateRentalProcessPricing(connection, id, values.pricing)
    else if (values.price !== undefined) await connection.execute('UPDATE processes SET price = ? WHERE id = ?', [values.price, id])
    if (values.rate !== undefined) await connection.execute('UPDATE processes SET rate = ? WHERE id = ?', [values.rate, id])
    if (values.rateUnit !== undefined) await connection.execute('UPDATE processes SET rate_unit = ? WHERE id = ?', [values.rateUnit, id])
    if (values.customerId !== undefined) await connection.execute('UPDATE processes SET customer_id = ? WHERE id = ?', [values.customerId, id])
    if (editing) await connection.execute('UPDATE processes SET updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [id])
    let processLabel = values.processNumber
    if (!editing) {
      if (allocateLabel) processLabel = await allocateLabel()
      const [rows] = await connection.execute(`${SELECT} WHERE p.id = ?`, [id])
      const snapshot = { ...processJson(rows[0]), createdBy: user ? { id: user.id, name: user.name || '' } : null }
      if (processLabel !== undefined) snapshot.processNumber = processLabel
      const [inserted] = await connection.execute('INSERT INTO process_reports (id, snapshot) VALUES (?, ?)', [id, JSON.stringify(snapshot)])
      // Older API clients can still omit the public ID; reserve their default too.
      if (processLabel === undefined && inserted.insertId != null) processLabel = formatProcessNumber(inserted.insertId)
    }
    if (processLabel !== undefined) {
      await connection.execute('UPDATE process_reports SET process_label = ? WHERE id = ?', [processLabel, id])
      await connection.execute('UPDATE processes SET process_label = ?, updated_at = updated_at WHERE id = ?', [processLabel, id])
    }
  }

  async function saveBatch(connection, entries, user) {
    const machines = new Map()
    const ordered = [...entries].sort((a, b) => a.values.machineId - b.values.machineId)
    for (const { values } of ordered) {
      machines.set(values.machineId, await lockMachine(connection, values.machineId))
    }
    const results = []
    let sequence
    const allocateLabel = async () => {
      sequence ??= await nextProcessSequence(connection, true)
      return formatProcessNumber(sequence++)
    }
    for (const { id, values, existingProcess } of entries) {
      const [existing] = await connection.execute(`${SELECT} WHERE p.id = ?${existingProcess ? ' FOR UPDATE' : ''}`, [id])
      if (existing.length) {
        const row = processJson(existing[0])
        const endDateMatches = row.endDate === values.endDate || (existingProcess && values.endDate === null)
        if (row.machineId !== String(values.machineId) || (!existingProcess && row.customerId !== values.customerId) ||
            row.rentalDate !== values.rentalDate || !endDateMatches ||
            row.returnedAt || row.status !== 'enable') {
          throw Object.assign(new Error('This Process has already been saved with different details.'), {
            status: 409, ...(existingProcess ? { fields: { rentalEquipment: true } } : {}),
          })
        }
        if (values.pricing) Object.assign(row, await updateRentalProcessPricing(connection, id, values.pricing))
        results.push(row)
        continue
      }
      if (existingProcess) {
        throw Object.assign(new Error('This Process is no longer available for this Rental Agreement.'), {
          status: 409, fields: { rentalEquipment: true },
        })
      }
      const machine = machines.get(values.machineId)
      if (!machine) {
        throw Object.assign(new Error('Please select an available machine.'), { status: 409, fields: { machineId: 'process.error.machineConflict' } })
      }
      await saveProcess(connection, machine, id, values, false, user, allocateLabel)
      const [rows] = await connection.execute(`${SELECT} WHERE p.id = ?`, [id])
      results.push(processJson(rows[0]))
    }
    return results
  }

  return {
    async confirmAgreementReturns(connection, { entries, hireFrom, hireTo, customerId, agreementId = '', sourceRentalId = null }) {
      const invalid = () => Object.assign(new Error('One or more Processes are no longer available for this Return Agreement.'), {
        status: 409, fields: { returnedEquipment: true },
      })
      const returnedAt = new Date(`${hireTo}T00:00:00+08:00`).toISOString().slice(0, 19).replace('T', ' ')
      const processes = new Map()
      const sourceRentalNumbers = new Set()
      const previousReturnStates = {}
      const today = malaysiaDate()
      let originalCompanyId
      for (const { id, pricing, retained } of entries.toSorted((a, b) => a.id.localeCompare(b.id))) {
        const item = JSON.stringify([{ process: { id } }])
        const [rows] = await connection.execute(`SELECT p.returned_at, p.customer_id, p.price, p.rate, p.rate_unit,
          DATE_FORMAT(p.rental_date, '%Y-%m-%d') AS rental_date, DATE_FORMAT(p.end_date, '%Y-%m-%d') AS end_date,
          (SELECT COALESCE(a.number, '') FROM agreements a WHERE a.kind = 'rental' AND (? IS NULL OR a.id = ?)
            AND JSON_CONTAINS(a.snapshot, ?, '$.items') LIMIT 1) AS rental_number,
          EXISTS (SELECT 1 FROM return_agreements a WHERE a.id <> ? AND JSON_CONTAINS(a.snapshot, ?, '$.items')) AS has_return
          FROM processes p WHERE p.id = ? FOR UPDATE`, [sourceRentalId, sourceRentalId, item, agreementId, item, id])
        const row = rows[0]
        if (row?.rental_number == null || row.has_return) throw invalid()
        if (row.rental_number) sourceRentalNumbers.add(row.rental_number)
        if (!row.returned_at && row.rental_date > today) {
          throw Object.assign(new Error('The rental has not started yet.'), {
            status: 409, fields: { returnedEquipment: true, returnStartsOn: row.rental_date },
          })
        }
        if (!retained && sourceRentalId && row.returned_at) {
          const [deletedReturns] = await connection.execute(`SELECT id FROM agreement_reports
            WHERE kind = 'return' AND deleted_at IS NOT NULL AND JSON_CONTAINS(snapshot, ?, '$.items')
            AND (JSON_UNQUOTE(JSON_EXTRACT(snapshot, '$.sourceRentalId')) = ?
              OR JSON_EXTRACT(snapshot, '$.sourceRentalId') IS NULL) LIMIT 1`, [item, sourceRentalId])
          if (!deletedReturns.length) throw invalid()
        }
        if (!agreementId && !sourceRentalId && (!row.customer_id || (originalCompanyId && originalCompanyId !== row.customer_id))) throw invalid()
        originalCompanyId = row.customer_id
        previousReturnStates[id] = { wasReturned: Boolean(row.returned_at), endDate: row.end_date,
          rentalDate: row.rental_date, customerId: row.customer_id, price: row.price, rate: row.rate, rateUnit: row.rate_unit }
        if (!row.returned_at && !await confirmProcessReturn(connection, id)) throw invalid()
        await connection.execute(`UPDATE processes SET rental_date = COALESCE(?, rental_date), end_date = ?, returned_at = ?,
          customer_id = COALESCE(?, customer_id), updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [hireFrom, hireTo, returnedAt, customerId ?? null, id])
        if (pricing) await updateRentalProcessPricing(connection, id, pricing)
        const [updated] = await connection.execute(`${SELECT} WHERE p.id = ?`, [id])
        processes.set(id, processJson(updated[0]))
      }
      return { processes, previousReturnStates, sourceRentalNumbers: [...sourceRentalNumbers] }
    },
    async nextNumber() {
      return formatProcessNumber(await nextProcessSequence(db))
    },
    confirmReturn: (id) => confirmProcessReturn(db, id),
    async changeStatus(id, status) {
      const [result] = await db.execute('UPDATE processes SET status = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [status, id])
      return result.affectedRows
    },
    async remove(id, user) {
      return (await deleteProcessWithReport(db, id, false, user)).removed
    },
    async list(machineId) {
      const where = machineId === undefined ? '' : ' WHERE p.machine_id = ?'
      const [rows] = await db.execute(`${SELECT}${where} ORDER BY p.created_at DESC, pr.process_number DESC, p.id DESC`,
        machineId === undefined ? [] : [machineId])
      return rows
    },
    async find(id) {
      const [rows] = await db.execute(`${SELECT} WHERE p.id = ?`, [id])
      return rows[0]
    },
    async save(id, values, editing = false, user = null) {
      await transaction(async (connection) => {
        const machine = await lockMachine(connection, values.machineId)
        await saveProcess(connection, machine, id, values, editing, user)
      })
    },
    saveBatch,
    async createBatch(entries, user) {
      const attempt = () => transaction((connection) => saveBatch(connection, entries, user))
      try {
        return await attempt()
      } catch (error) {
        // Concurrent inserts can contend for the first number when the report table is empty.
        if (error.code === 'ER_LOCK_DEADLOCK' || error.fields?.processNumber === 'process.error.numberDuplicate') return attempt()
        throw error
      }
    },
  }
}
