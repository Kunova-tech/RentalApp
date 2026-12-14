import { machineJson } from '../models/machineModel.js'
import { validateMachine, validateMachineCondition } from '../validators/machineValidator.js'
import { MACHINE_NUMBER_PREFIX, nextMachineNumber, normalizeMachinePrefix } from '../../../src/utils/machines.js'
import { validDateOnly } from '../../../src/utils/dates.js'

function validatePrefix(value) {
  const prefix = normalizeMachinePrefix(value)
  if (prefix === null) {
    throw Object.assign(new Error('Invalid machine number prefix.'), { status: 400 })
  }
  return prefix
}

function validateAvailability(body) {
  if (!['in_stock', 'checking', 'scrap'].includes(body?.availability)) {
    throw Object.assign(new Error('Availability must be in_stock, checking or scrap. Rented out is calculated automatically.'), { status: 400 })
  }
  return body.availability === 'in_stock' ? null : body.availability
}

function serviceRecordValues(body) {
  const date = body?.date
  const remark = typeof body?.remark === 'string' ? body.remark.trim() : ''
  if (!validDateOnly(date) || !remark || remark.length > 1000) {
    throw Object.assign(new Error('Enter a valid service date and a remark of up to 1,000 characters.'), { status: 400 })
  }
  return [date, remark]
}

export function createMachineService(repository) {
  const notFound = () => Object.assign(new Error('Machine not found.'), { status: 404 })
  const serviceNotFound = () => Object.assign(new Error('Service record not found.'), { status: 404 })
  const get = async (id, activeOnly = true) => {
    const row = await repository.find(id, activeOnly)
    if (!row) throw notFound()
    return machineJson(row)
  }
  const availabilityFailure = async (id, availability) => {
    if (availability) {
      await get(id)
      throw Object.assign(new Error('Rented out machines cannot be changed to Scrap or Checking. Confirm the return first.'), { status: 409 })
    }
    throw notFound()
  }
  return {
    async listServiceHistory(id) {
      const history = await repository.listServiceHistory(id)
      if (!history) throw notFound()
      return history
    },
    async addServiceRecord(id, body) {
      const record = await repository.addServiceRecord(id, ...serviceRecordValues(body))
      if (!record) throw notFound()
      return record
    },
    async updateServiceRecord(id, recordId, body) {
      const record = await repository.updateServiceRecord(id, recordId, ...serviceRecordValues(body))
      if (!record) throw serviceNotFound()
      return record
    },
    async removeServiceRecord(id, recordId) {
      if (!await repository.removeServiceRecord(id, recordId)) throw serviceNotFound()
    },
    async changeAvailability(id, body) {
      const availability = validateAvailability(body)
      if (!await repository.changeAvailability(id, availability)) await availabilityFailure(id, availability)
      return get(id)
    },
    async list() { return (await repository.list()).map(machineJson) },
    get,
    async nextTesNo(value) {
      const prefix = validatePrefix(value ?? MACHINE_NUMBER_PREFIX)
      return nextMachineNumber(await repository.listTesNumbers(), prefix)
    },
    async create(body) {
      const values = validateMachine(body)
      const prefix = body.tesNoPrefix === undefined ? undefined : validatePrefix(body.tesNoPrefix)
      const id = await repository.create(values, prefix)
      return get(id, false)
    },
    async update(id, body) {
      const availability = body?.availability === undefined ? undefined : validateAvailability(body)
      if (!await repository.update(id, validateMachine(body), availability)) await availabilityFailure(id, availability)
      return get(id)
    },
    async changeCondition(id, body) {
      if (!await repository.changeCondition(id, validateMachineCondition(body))) throw notFound()
      return get(id)
    },
    async remove(id) {
      if (await repository.remove(id)) return
      const machine = await get(id)
      if (machine.hasActiveRental) {
        throw Object.assign(new Error('Return this machine before deleting it.'), {
          status: 409, fields: { activeRental: true },
        })
      }
      throw notFound()
    },
    async restore(id) {
      if (!await repository.restore(id)) throw notFound()
      return get(id)
    },
  }
}
