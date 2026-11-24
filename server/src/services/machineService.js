import { machineJson } from '../models/machineModel.js'
import { validateMachine, validateMachineCondition } from '../validators/machineValidator.js'
import { validateStatus } from '../validators/statusValidator.js'

export function createMachineService(repository) {
  const notFound = () => Object.assign(new Error('Machine not found.'), { status: 404 })
  const get = async (id, activeOnly = true) => {
    const row = await repository.find(id, activeOnly)
    if (!row) throw notFound()
    return machineJson(row)
  }
  return {
    async changeBroken(id, body) {
      if (typeof body?.broken !== 'boolean') throw Object.assign(new Error('Broken must be true or false.'), { status: 400 })
      if (!await repository.changeBroken(id, body.broken)) throw notFound()
      return get(id)
    },
    async list() { return (await repository.list()).map(machineJson) },
    get,
    async changeStatus(id, body) {
      if (!await repository.changeStatus(id, validateStatus(body))) throw notFound()
      return get(id)
    },
    async nextTesNo() {
      const numbers = await repository.listTesNumbers()
      const max = numbers.reduce((current, tes) => {
        const match = tes.match(/^TES(\d+)$/i)
        const number = match ? BigInt(match[1]) : 0n
        return number > current ? number : current
      }, 0n)
      return `TES${String(max + 1n).padStart(4, '0')}`
    },
    async create(body) {
      const id = await repository.create(validateMachine(body))
      return get(id, false)
    },
    async update(id, body) {
      if (body?.broken !== undefined && typeof body.broken !== 'boolean') throw Object.assign(new Error('Broken must be true or false.'), { status: 400 })
      if (!await repository.update(id, validateMachine(body), body.broken)) throw notFound()
      return get(id)
    },
    async changeCondition(id, body) {
      if (!await repository.changeCondition(id, validateMachineCondition(body))) throw notFound()
      return get(id)
    },
    async remove(id) {
      if (!await repository.remove(id)) throw notFound()
    },
    async restore(id) {
      if (!await repository.restore(id)) throw notFound()
      return get(id)
    },
  }
}
