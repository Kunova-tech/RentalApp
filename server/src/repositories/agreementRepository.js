export function createAgreementRepository(db) {
  return {
    async reserveNumber(requestId, kind) {
      const connection = await db.getConnection()
      try {
        await connection.beginTransaction()
        // Serialize allocation and retries under one database lock.
        const [counters] = await connection.execute('SELECT next_number FROM agreement_counter WHERE id = 1 FOR UPDATE')
        const [existing] = await connection.execute('SELECT number, kind FROM agreement_numbers WHERE request_id = ?', [requestId])
        if (existing[0] && existing[0].kind !== kind) throw Object.assign(new Error('Agreement type does not match the reserved number.'), { status: 409 })
        let number = existing[0]?.number
        if (number == null) {
          number = counters[0].next_number
          await connection.execute('INSERT INTO agreement_numbers (request_id, number, kind) VALUES (?, ?, ?)', [requestId, number, kind])
          await connection.execute('UPDATE agreement_counter SET next_number = next_number + 1 WHERE id = 1')
        }
        await connection.commit()
        return String(number).padStart(5, '0')
      } catch (error) {
        await connection.rollback()
        throw error
      } finally { connection.release() }
    },
  }
}
