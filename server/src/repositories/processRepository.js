const SELECT = `SELECT m.*, p.id AS process_id,
  p.status AS process_status,
  DATE_FORMAT(p.rental_date, '%Y-%m-%d') AS rental_date,
  DATE_FORMAT(p.end_date, '%Y-%m-%d') AS end_date,
  p.rental_time, p.return_time,
  p.created_at AS process_created_at
  FROM processes p JOIN machines m ON m.id = p.machine_id`

export function createProcessRepository(db) {
  return {
    async changeStatus(id, status) {
      const [result] = await db.execute('UPDATE processes SET status = ? WHERE id = ?', [status, id])
      return result.affectedRows
    },
    async remove(id) {
      const [result] = await db.execute('DELETE FROM processes WHERE id = ?', [id])
      return result.affectedRows > 0
    },
    async list() {
      const [rows] = await db.execute(`${SELECT} ORDER BY p.created_at DESC, p.id DESC`)
      return rows
    },
    async find(id) {
      const [rows] = await db.execute(`${SELECT} WHERE p.id = ?`, [id])
      return rows[0]
    },
    async save(id, values, editing = false) {
      const connection = await db.getConnection()
      try {
        await connection.beginTransaction()
        const [machines] = await connection.execute('SELECT id FROM machines WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [values.machineId])
        if (!machines[0]) throw Object.assign(new Error('Please select an available machine.'), { status: 400, fields: { machineId: 'process.error.machine' } })
        if (editing) {
          const [rows] = await connection.execute('SELECT id FROM processes WHERE id = ? FOR UPDATE', [id])
          if (!rows[0]) throw Object.assign(new Error('Process not found.'), { status: 404 })
          await connection.execute('UPDATE processes SET machine_id = ?, rental_date = ?, end_date = ? WHERE id = ?', [values.machineId, values.rentalDate, values.endDate, id])
        } else {
          await connection.execute('INSERT INTO processes (id, machine_id, rental_date, end_date) VALUES (?, ?, ?, ?)', [id, values.machineId, values.rentalDate, values.endDate])
        }
        if (values.rentalTime !== undefined || values.returnTime !== undefined) {
          await connection.execute('UPDATE processes SET rental_time = ?, return_time = ? WHERE id = ?', [values.rentalTime ?? null, values.returnTime ?? null, id])
        }
        await connection.commit()
      } catch (error) {
        await connection.rollback()
        throw error
      } finally { connection.release() }
    },
  }
}
