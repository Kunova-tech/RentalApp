import { createServer } from 'node:http'
import { machineRoutes } from './machineRoutes.js'
import { CUSTOMER_COLUMNS, customerId, customerJson, validateCustomer } from './customers.js'

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw Object.assign(new Error('Content-Type must be application/json.'), { status: 415 })
  }
  const chunks = []
  let length = 0
  let oversized = false
  for await (const chunk of req) {
    length += chunk.length
    if (length > 16 * 1024) oversized = true
    if (!oversized) chunks.push(chunk)
  }
  if (oversized) throw Object.assign(new Error('Request body is too large.'), { status: 413 })
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('Invalid JSON body.'), { status: 400 })
  }
}

export function createApp(db) {
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname
      if (await machineRoutes(req, res, path, db, { json, readJson })) return
      if (req.method === 'GET' && path === '/api/health') {
        await db.execute('SELECT 1')
        return json(res, 200, { status: 'ok', database: 'connected', provider: 'mysql' })
      }
      if (req.method === 'GET' && path === '/api/customers') {
        const [customers] = await db.execute('SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY id DESC')
        return json(res, 200, { data: customers.map(customerJson) })
      }
      if (req.method === 'POST' && path === '/api/customers') {
        const values = validateCustomer(await readJson(req))
        const columns = Object.values(CUSTOMER_COLUMNS)
        const [result] = await db.execute(`INSERT INTO customers (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, values)
        const [customers] = await db.execute('SELECT * FROM customers WHERE id = ?', [result.insertId])
        const customer = customers[0]
        return json(res, 201, { data: customerJson(customer) })
      }
      const match = path.match(/^\/api\/customers\/([^/]+)(\/restore)?$/)
      if (match) {
        const id = customerId(match[1])
        const restore = Boolean(match[2])
        if (req.method === 'POST' && restore) {
          const [result] = await db.execute('UPDATE customers SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL', [id])
          if (!result.affectedRows) return json(res, 404, { error: 'Deleted customer not found.' })
        } else if (req.method === 'PUT' && !restore) {
          const values = validateCustomer(await readJson(req))
          const [result] = await db.execute(`UPDATE customers SET ${Object.values(CUSTOMER_COLUMNS).map((column) => `${column} = ?`).join(', ')} WHERE id = ? AND deleted_at IS NULL`, [...values, id])
          if (!result.affectedRows) return json(res, 404, { error: 'Customer not found.' })
        } else if (req.method === 'DELETE' && !restore) {
          const [result] = await db.execute('UPDATE customers SET deleted_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND deleted_at IS NULL', [id])
          if (!result.affectedRows) return json(res, 404, { error: 'Customer not found.' })
          res.writeHead(204)
          return res.end()
        } else if (req.method !== 'GET' || restore) {
          return json(res, 405, { error: 'Method not allowed.' })
        }
        const [customers] = await db.execute('SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL', [id])
        if (!customers.length) return json(res, 404, { error: 'Customer not found.' })
        return json(res, 200, { data: customerJson(customers[0]) })
      }
      return json(res, 404, { error: 'API endpoint not found.' })
    } catch (error) {
      if (error.status) return json(res, error.status, { error: error.message, fields: error.fields })
      console.error(error)
      return json(res, 500, { error: 'Internal server error.' })
    }
  })
}
