import { randomUUID } from 'node:crypto'
import { processJson } from '../models/processModel.js'
import { validateProcess } from '../validators/processValidator.js'
import { validateStatus } from '../validators/statusValidator.js'

export function createProcessService(repository) {
  const get = async (id) => {
    const row = await repository.find(id)
    if (!row) throw Object.assign(new Error('Process not found.'), { status: 404 })
    return processJson(row)
  }
  return {
    get,
    nextNumber: () => repository.nextNumber(),
    async confirmReturn(id) {
      const process = await get(id)
      if (process.returnedAt) return process
      if (!await repository.confirmReturn(id)) throw Object.assign(new Error('Only enabled rentals that have started and have a saved rental agreement can be returned.'), { status: 409 })
      return get(id)
    },
    async changeStatus(id, body) {
      if (!await repository.changeStatus(id, validateStatus(body))) throw Object.assign(new Error('Process not found.'), { status: 404 })
      return get(id)
    },
    async remove(id, user) {
      if (!await repository.remove(id, user)) throw Object.assign(new Error('Process not found.'), { status: 404 })
      return { id }
    },
    async list() { return (await repository.list()).map(processJson) },
    async create(body, user) {
      const values = validateProcess(body)
      const id = randomUUID()
      await repository.save(id, values, false, user)
      return get(id)
    },
    async update(id, body) {
      await repository.save(id, validateProcess(body), true)
      return get(id)
    },
  }
}
