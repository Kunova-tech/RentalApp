import { json } from '../utils/http.js'

export function createHealthController(repository) {
  return async (req, res) => {
    await repository.check()
    json(res, 200, { status: 'ok', database: 'connected', provider: 'mysql' })
  }
}
