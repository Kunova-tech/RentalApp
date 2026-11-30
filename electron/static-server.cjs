const fs = require('node:fs/promises')
const path = require('node:path')

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' }
exports.createDesktopHandler = (directory, getOrigin) => async (req, res) => {
  const origin = getOrigin()
  if (!origin || req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) {
    res.writeHead(403); res.end('Forbidden'); return true
  }
  const pathname = new URL(req.url, origin).pathname
  if (pathname === '/api' || pathname.startsWith('/api/')) return false
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return true }
  let decoded
  try { decoded = decodeURIComponent(pathname) } catch { res.writeHead(400); res.end(); return true }
  const root = path.resolve(directory)
  const target = path.resolve(root, `.${decoded}`)
  if (decoded.includes('\\') || decoded.includes('\0') || !target.startsWith(`${root}${path.sep}`) && target !== root) {
    res.writeHead(403); res.end(); return true
  }
  if (decoded.split('/').some((part) => part.startsWith('.'))) {
    res.writeHead(404); res.end(); return true
  }
  let data
  let file = target
  try { data = await fs.readFile(file) }
  catch {
    if (path.extname(decoded) || decoded.startsWith('/assets/')) { res.writeHead(404); res.end(); return true }
    file = path.join(root, 'index.html')
    data = await fs.readFile(file)
  }
  // Web builds may load Google Fonts. Desktop pages use installed system fonts.
  if (path.extname(file) === '.html') {
    data = data.toString('utf8').replace(/<link\b[^>]*\bdata-online-font\b[^>]*>/gi, '')
  }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  })
  res.end(req.method === 'HEAD' ? undefined : data)
  return true
}
