import { MACHINE_COLUMNS, machineConflict, machineId, machineJson, validateMachine } from './machines.js'

export async function machineRoutes(req, res, path, db, { json, readJson }) {
  if (path !== '/api/machines' && !path.startsWith('/api/machines/')) return false
  try {
    if (path === '/api/machines/next-tes-no' && req.method === 'GET') {
      const [rows] = await db.execute('SELECT tes_no FROM machines')
      const max = rows.reduce((current, row) => {
        const match = row.tes_no.match(/^TES(\d+)$/i)
        const number = match ? BigInt(match[1]) : 0n
        return number > current ? number : current
      }, 0n)
      json(res, 200, { data: `TES${String(max + 1n).padStart(4, '0')}` })
      return true
    }
    if (path === '/api/machines') {
      if (req.method === 'GET') {
        const [rows] = await db.execute('SELECT * FROM machines WHERE deleted_at IS NULL ORDER BY id DESC')
        json(res, 200, { data: rows.map(machineJson) })
        return true
      }
      if (req.method === 'POST') {
        const values = validateMachine(await readJson(req))
        const columns = Object.values(MACHINE_COLUMNS)
        const [result] = await db.execute(`INSERT INTO machines (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, values)
        const [rows] = await db.execute('SELECT * FROM machines WHERE id = ?', [result.insertId])
        json(res, 201, { data: machineJson(rows[0]) })
        return true
      }
      json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    const match = path.match(/^\/api\/machines\/([^/]+)(?:\/(restore|condition))?$/)
    if (!match) { json(res, 404, { error: 'API endpoint not found.' }); return true }
    const id = machineId(match[1])
    const action = match[2]
    let result
    if (req.method === 'PUT' && !action) {
      const values = validateMachine(await readJson(req))
      ;[result] = await db.execute(`UPDATE machines SET ${Object.values(MACHINE_COLUMNS).map((column) => `${column} = ?`).join(', ')} WHERE id = ? AND deleted_at IS NULL`, [...values, id])
    } else if (req.method === 'PATCH' && action === 'condition') {
      const body = await readJson(req)
      if (!['new', 'used'].includes(body?.condition)) {
        json(res, 400, { error: 'Invalid machine condition.', fields: { condition: { key: 'machineError.condition' } } }); return true
      }
      ;[result] = await db.execute('UPDATE machines SET machine_condition = ? WHERE id = ? AND deleted_at IS NULL', [body.condition, id])
    } else if (req.method === 'DELETE' && !action) {
      ;[result] = await db.execute('UPDATE machines SET deleted_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND deleted_at IS NULL', [id])
      if (!result.affectedRows) json(res, 404, { error: 'Machine not found.' })
      else { res.writeHead(204); res.end() }
      return true
    } else if (req.method === 'POST' && action === 'restore') {
      ;[result] = await db.execute('UPDATE machines SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL', [id])
    } else if (req.method !== 'GET' || action) {
      json(res, 405, { error: 'Method not allowed.' }); return true
    }
    if (result && !result.affectedRows) { json(res, 404, { error: 'Machine not found.' }); return true }
    const [rows] = await db.execute('SELECT * FROM machines WHERE id = ? AND deleted_at IS NULL', [id])
    if (!rows.length) json(res, 404, { error: 'Machine not found.' })
    else json(res, 200, { data: machineJson(rows[0]) })
    return true
  } catch (error) {
    const conflict = machineConflict(error)
    if (!conflict) throw error
    json(res, 409, conflict)
    return true
  }
}
