export function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

export async function readJson(req, maxBytes = 16 * 1024) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw Object.assign(new Error('Content-Type must be application/json.'), { status: 415 })
  }
  const chunks = []
  let length = 0
  let oversized = false
  for await (const chunk of req) {
    length += chunk.length
    if (length > maxBytes) oversized = true
    if (!oversized) chunks.push(chunk)
  }
  if (oversized) throw Object.assign(new Error('Request body is too large.'), { status: 413 })
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('Invalid JSON body.'), { status: 400 })
  }
}
