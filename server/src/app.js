import { createServer } from 'node:http'

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

export function createApp(db) {
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname
      if (req.method === 'GET' && path === '/api/health') {
        await db.execute('SELECT 1')
        return json(res, 200, { status: 'ok', database: 'connected', provider: 'mysql' })
      }
      return json(res, 404, { error: 'API endpoint not found.' })
    } catch (error) {
      console.error(error)
      return json(res, 500, { error: 'Internal server error.' })
    }
  })
}
