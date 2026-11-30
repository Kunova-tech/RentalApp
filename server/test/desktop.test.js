import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createDesktopHandler } from '../../electron/static-server.cjs'

test('desktop serves built pages and SPA routes, isolates API and blocks foreign origins and traversal', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'rental-desktop-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  await writeFile(path.join(directory, 'index.html'), '<html>RentalApp</html>')
  await mkdir(path.join(directory, 'assets'))
  await writeFile(path.join(directory, 'assets/app.js'), 'console.log("app")')
  const handler = createDesktopHandler(directory, () => 'http://127.0.0.1:12345')
  const request = async (url, { method = 'GET', headers = {} } = {}) => {
    const result = {}
    result.handled = await handler({ url, method, headers: { host: '127.0.0.1:12345', ...headers } }, {
      writeHead(status, responseHeaders) { result.status = status; result.headers = responseHeaders },
      end(body) { result.body = body?.toString() },
    })
    return result
  }
  assert.equal((await request('/login')).body, '<html>RentalApp</html>')
  assert.equal((await request('/report/agreement')).status, 200)
  assert.match((await request('/assets/app.js')).headers['Content-Type'], /javascript/)
  assert.equal((await request('/assets/missing.js')).status, 404)
  assert.equal((await request('/server/.env')).status, 404)
  assert.equal((await request('/api/processes')).handled, false)
  assert.equal((await request('/api/health', { headers: { origin: 'https://other.example' } })).status, 403)
  assert.equal((await request('/login', { headers: { host: 'other.example' } })).status, 403)
  assert.equal((await request('/%2e%2e%2fserver/.env')).status, 403)
  assert.equal((await request('/%5cserver/.env')).status, 403)
  assert.equal((await request('/%zz')).status, 400)
  assert.equal((await request('/login', { method: 'HEAD' })).body, undefined)
  assert.equal((await request('/login', { method: 'POST' })).status, 405)
  assert.match((await request('/login')).headers['Content-Security-Policy'], /connect-src 'self'/)
  await writeFile(path.join(directory, 'index.html'), '<html><link data-online-font href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans" rel="stylesheet"><link href="/assets/app.css" rel="stylesheet">RentalApp</html>')
  for (const route of ['/login', '/index.html', '/report/agreement']) {
    const page = (await request(route)).body
    assert.doesNotMatch(page, /fonts\.googleapis\.com|data-online-font/)
    assert.match(page, /\/assets\/app\.css/)
  }
})
