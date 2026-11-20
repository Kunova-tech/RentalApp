import { machineConflict } from '../utils/databaseErrors.js'
import { json } from '../utils/http.js'

export function handleError(res, error) {
  if (error.status) return json(res, error.status, { error: error.message, fields: error.fields })
  const conflict = machineConflict(error)
  if (conflict) return json(res, 409, conflict)
  console.error(error)
  return json(res, 500, { error: 'Internal server error.' })
}
