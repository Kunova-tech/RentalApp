import { createHash, randomUUID } from 'node:crypto'
import { agreementDefaults } from '../models/agreementDefaults.js'
import { restoreRentalStatus, withSourceRentalNumbers } from './agreementReportRepository.js'
import { agreementProcessIds, cancelRemovedRentalProcesses, checkRentalProcessLinks, syncRentalProcesses } from '../utils/agreementProcesses.js'

const SAVED_AGREEMENTS = '(SELECT * FROM agreements UNION ALL SELECT * FROM return_agreements) AS saved_agreements'
const AGREEMENT_NUMBERS = `(SELECT id, number FROM ${SAVED_AGREEMENTS}
  UNION ALL SELECT id, number FROM agreement_reports) AS agreement_numbers`
const numberConflict = () => Object.assign(new Error('This Agreement No. is already in use.'), {
  status: 409, fields: { agreementNumber: 'agreement.numberDuplicate' },
})
const tokenHash = (token) => createHash('sha256').update(token).digest('hex')
function publicSnapshot(snapshot) {
  if (!snapshot) return snapshot
  const document = typeof snapshot === 'string' ? JSON.parse(snapshot) : { ...snapshot }
  delete document.equipmentEditHash
  return document
}
const tableFor = (kind) => {
  if (!['rental', 'return'].includes(kind)) throw Object.assign(new Error('Invalid agreement type.'), { status: 400 })
  return kind === 'return' ? 'return_agreements' : 'agreements'
}

async function nextSavedNumber(db) {
  const [rows] = await db.execute(`SELECT number FROM ${AGREEMENT_NUMBERS}`)
  let last = 0n
  for (const row of rows) {
    if (/^\d+$/.test(row.number) && BigInt(row.number) > last) last = BigInt(row.number)
  }
  return String(last + 1n).padStart(5, '0')
}

async function writeDefaults(db, kind, snapshot, userId) {
  await db.execute(`INSERT INTO agreement_defaults (kind, configuration, updated_by) VALUES (?, ?, ?)
    ON DUPLICATE KEY UPDATE configuration = VALUES(configuration), updated_by = VALUES(updated_by)`,
  [kind, JSON.stringify(agreementDefaults(snapshot)), userId])
}

export function createAgreementRepository(db) {
  return {
    async defaults(kind) {
      const [rows] = await db.execute('SELECT configuration FROM agreement_defaults WHERE kind = ?', [kind])
      const config = rows[0]?.configuration
      return typeof config === 'string' ? JSON.parse(config) : config ?? null
    },
    async saveDefaults(kind, configuration, userId) {
      await writeDefaults(db, kind, configuration, userId)
    },
    async processLinks() {
      const [rows] = await db.execute(`SELECT id, kind, number, snapshot FROM ${SAVED_AGREEMENTS} ORDER BY created_at DESC, id`)
      return rows.flatMap((row) => {
        const snapshot = typeof row.snapshot === 'string' ? JSON.parse(row.snapshot) : row.snapshot
        const processIds = [...new Set(snapshot.items.map((item) => item.process?.id).filter(Boolean))]
        return processIds.map((processId) => ({ processId, id: row.id, kind: row.kind, number: row.number }))
      })
    },
    async deletedReturnLinks() {
      const [rows] = await db.execute("SELECT snapshot FROM agreement_reports WHERE kind = 'return' AND deleted_at IS NOT NULL")
      return new Set(rows.flatMap(({ snapshot }) => {
        const document = typeof snapshot === 'string' ? JSON.parse(snapshot) : snapshot
        return (document?.items ?? []).filter((item) => item.process?.id)
          .map((item) => `${document.sourceRentalId ?? ''}:${item.process.id}`)
      }))
    },
    async nextNumber() {
      return nextSavedNumber(db)
    },
    async forProcess(processId) {
      const [rows] = await db.execute(`SELECT id, kind, number FROM ${SAVED_AGREEMENTS}
        WHERE JSON_CONTAINS(snapshot, ?, '$.items') ORDER BY created_at DESC, id`,
      [JSON.stringify([{ process: { id: processId } }])])
      return rows
    },
    async get(id) {
      const [rows] = await db.execute(`SELECT id, kind, number, snapshot, created_at, updated_at FROM ${SAVED_AGREEMENTS} WHERE id = ?`, [id])
      if (!rows[0]) return null
      const row = rows[0]
      const snapshot = publicSnapshot(row.snapshot)
      return { id: row.id, kind: row.kind, number: row.number,
        snapshot: row.kind === 'return' ? await withSourceRentalNumbers(db, snapshot) : snapshot,
        createdAt: row.created_at, updatedAt: row.updated_at }
    },
    async closeEquipmentEdit(id, token, userId) {
      const connection = await db.getConnection()
      try {
        await connection.beginTransaction()
        const [[report]] = await connection.execute('SELECT kind, deleted_at FROM agreement_reports WHERE id = ? FOR UPDATE', [id])
        if (!report || report.deleted_at) { await connection.commit(); return }
        const table = tableFor(report.kind)
        const [[row]] = await connection.execute(`SELECT snapshot FROM ${table} WHERE id = ? AND created_by = ?`, [id, userId])
        const stored = typeof row?.snapshot === 'string' ? JSON.parse(row.snapshot) : row?.snapshot
        if (stored?.equipmentEditHash === tokenHash(token)) {
          await connection.execute(`UPDATE ${table} SET snapshot = ?, updated_at = updated_at WHERE id = ?`, [JSON.stringify(publicSnapshot(stored)), id])
        }
        await connection.commit()
      } catch (error) {
        await connection.rollback()
        throw error
      } finally { connection.release() }
    },
    async save(id, kind, snapshot, userId, autoNumber = false, saveDefaults = false, user = null, prepareSnapshot, authorizeSave, equipmentEditToken, updateReturnSnapshot) {
      const table = tableFor(kind)
      const editEquipment = Boolean(equipmentEditToken)
      const editRentalEquipment = editEquipment && kind === 'rental'
      const connection = await db.getConnection()
      let locked = false
      let lockName
      let inTransaction = false
      let stage = 'read-database-name'
      let reusable = true
      try {
        // A connection-level, database-scoped lock also works when agreements is empty.
        const [databases] = await connection.execute('SELECT DATABASE() AS database_name')
        if (!databases[0]?.database_name) throw new Error('No database selected for agreement saving.')
        // Hash in Node: some MySQL installations do not provide SHA1().
        lockName = `rentalapp.agreement.${createHash('sha256').update(databases[0].database_name).digest('hex').slice(0, 40)}`
        stage = 'acquire-lock'
        const [locks] = await connection.execute('SELECT GET_LOCK(?, 10) AS acquired', [lockName])
        if (locks[0]?.acquired !== 1) throw Object.assign(new Error('Agreement saving is busy. Please retry.'), { status: 503 })
        locked = true
        stage = 'begin-transaction'
        await connection.beginTransaction()
        inTransaction = true
        stage = 'read-agreement'
        const [reports] = await connection.execute('SELECT deleted_at FROM agreement_reports WHERE id = ? FOR UPDATE', [id])
        if (reports[0]?.deleted_at) throw Object.assign(new Error('This agreement has been deleted.'), { status: 409 })
        const checkLinks = authorizeSave && kind === 'rental'
        const [existing] = await connection.execute(`SELECT id, kind, number, created_by, snapshot FROM ${SAVED_AGREEMENTS} WHERE id = ?`, [id])
        authorizeSave?.(editEquipment || (existing[0] && !prepareSnapshot) ? 'edit' : 'create')
        if (editEquipment && !existing[0]) throw Object.assign(new Error('Agreement not found.'), { status: 404 })
        if (existing[0] && existing[0].kind !== kind) {
          throw Object.assign(new Error('Agreement type does not match the saved agreement.'), { status: 409 })
        }
        const stored = existing[0]?.snapshot
        const storedSnapshot = typeof stored === 'string' ? JSON.parse(stored) : stored
        const savedSnapshot = publicSnapshot(storedSnapshot)
        if (editEquipment && (existing[0].created_by !== userId || storedSnapshot.equipmentEditHash !== tokenHash(equipmentEditToken))) {
          throw Object.assign(new Error('The equipment list is locked after leaving the agreement page.'), {
            status: 409, fields: { equipmentLocked: true },
          })
        }
        if (prepareSnapshot && existing[0] && !editEquipment) {
          const ids = new Set(savedSnapshot.items.map((item) => item.process?.id))
          if (savedSnapshot.items.length !== snapshot.items.length ||
              !snapshot.items.every((item) => ids.has((kind === 'return' ? item.process.id : item.id).toLowerCase()))) {
            throw Object.assign(new Error('This agreement has already been saved with other equipment.'), { status: 409 })
          }
          await connection.commit()
          inTransaction = false
          return { id, kind, number: existing[0].number, snapshot: savedSnapshot }
        }
        stage = 'calculate-number'
        const number = autoNumber ? existing[0]?.number ?? await nextSavedNumber(connection) : snapshot.values.no.trim()
        const [duplicates] = await connection.execute(`SELECT id FROM ${AGREEMENT_NUMBERS}
          WHERE LOWER(number) = LOWER(?) AND id <> ? LIMIT 1`, [number, id])
        if (duplicates.length) throw numberConflict()
        stage = 'prepare-processes'
        const prepared = prepareSnapshot ? await prepareSnapshot(connection, savedSnapshot, existing[0]?.id)
          : updateReturnSnapshot ? await updateReturnSnapshot(connection, savedSnapshot, id) : snapshot
        if (checkLinks) await checkRentalProcessLinks(connection, prepared, savedSnapshot, editRentalEquipment)
        if (editRentalEquipment) await cancelRemovedRentalProcesses(connection, id, savedSnapshot, prepared, user)
        if (editEquipment && kind === 'return') {
          const retainedIds = new Set(prepared.items.map((item) => item.process?.id))
          for (const processId of Object.keys(savedSnapshot.previousReturnStates ?? {}).sort()) {
            if (!retainedIds.has(processId)) {
              await restoreRentalStatus(connection, processId, id, savedSnapshot.previousReturnStates[processId], savedSnapshot.sourceRentalId)
            }
          }
        }
        const document = kind === 'rental' ? await syncRentalProcesses(connection, prepared, Boolean(prepareSnapshot), savedSnapshot, editRentalEquipment) : prepared
        const savedDocument = { ...publicSnapshot(document), values: { ...document.values, no: number } }
        const newToken = !existing[0] && authorizeSave && (kind === 'rental' || prepareSnapshot) ? randomUUID() : undefined
        const equipmentEditHash = newToken ? tokenHash(newToken) : storedSnapshot?.equipmentEditHash
        const payload = JSON.stringify(equipmentEditHash ? { ...savedDocument, equipmentEditHash } : savedDocument)
        stage = existing[0] ? 'update-agreement' : 'insert-agreement'
        if (existing[0]) {
          await connection.execute(`UPDATE ${table} SET number = ?, snapshot = ?, updated_by = ? WHERE id = ?`,
            [number, payload, userId, id])
        } else {
          await connection.execute(`INSERT INTO ${table} (id, kind, number, snapshot, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?)`,
            [id, kind, number, payload, userId, userId])
        }
        stage = 'save-report'
        const processIds = JSON.stringify(await agreementProcessIds(connection, savedDocument))
        if (existing[0]) {
          await connection.execute(`UPDATE agreement_reports SET number = ?, snapshot = ?, process_ids = ?,
            updated_at = CURRENT_TIMESTAMP(3), updated_by = ? WHERE id = ? AND deleted_at IS NULL`,
            [number, JSON.stringify(savedDocument), processIds, JSON.stringify({ id: userId, name: user?.name || '' }), id])
        } else {
          await connection.execute(`INSERT INTO agreement_reports (id, kind, number, snapshot, process_ids, created_by, created_at)
            SELECT id, kind, number, ?, ?, ?, created_at FROM ${table} WHERE id = ?`,
          [JSON.stringify(savedDocument), processIds, JSON.stringify({ id: userId, name: user?.name || '' }), id])
        }
        if (saveDefaults) {
          stage = 'save-defaults'
          await writeDefaults(connection, kind, snapshot, userId)
        }
        stage = 'commit'
        await connection.commit()
        inTransaction = false
        return { id, kind, number, ...(newToken ? { equipmentEditToken: newToken } : {}),
          ...(prepareSnapshot || prepared !== snapshot || document !== prepared ? { snapshot: savedDocument } : {}) }
      } catch (error) {
        if (inTransaction) {
          try { await connection.rollback() }
          catch { reusable = false }
        }
        if (stage === 'prepare-processes' && error.code === 'ER_LOCK_DEADLOCK') {
          throw Object.assign(new Error('Process saving is busy. Please retry.'), { status: 503 })
        }
        if (error.code === 'ER_DUP_ENTRY' && ['insert-agreement', 'update-agreement'].includes(stage)) throw numberConflict()
        if (!error.status) {
          console.error('Agreement save failed:', { stage, code: error.code, detail: error.sqlMessage || error.message })
          if (process.env.NODE_ENV !== 'production') {
            throw Object.assign(new Error(`Agreement save failed (${error.code || 'UNKNOWN'}; ${stage}). ${error.sqlMessage || error.message}`), { status: 500 })
          }
        }
        throw error
      } finally {
        if (locked) {
          try {
            const [locks] = await connection.execute('SELECT RELEASE_LOCK(?) AS released', [lockName])
            reusable = reusable && locks[0]?.released === 1
          } catch { reusable = false }
        }
        // Never put a connection holding a named lock back into the pool.
        if (reusable) connection.release()
        else connection.destroy()
      }
    },
    async reserveNumber(requestId, kind) {
      // Compatibility for older clients: previews no longer reserve or consume numbers.
      const [rows] = await db.execute(`SELECT number, kind FROM ${SAVED_AGREEMENTS} WHERE id = ?`, [requestId])
      if (rows[0] && rows[0].kind !== kind) throw Object.assign(new Error('Agreement type does not match the saved agreement.'), { status: 409 })
      return rows[0]?.number ?? nextSavedNumber(db)
    },
  }
}
