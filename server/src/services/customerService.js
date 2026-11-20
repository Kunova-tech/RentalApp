import { customerJson } from '../models/customerModel.js'
import { validateCustomer } from '../validators/customerValidator.js'
import { validateStatus } from '../validators/statusValidator.js'

export function createCustomerService(repository) {
  const notFound = (message = 'Customer not found.') => Object.assign(new Error(message), { status: 404 })
  const get = async (id, activeOnly = true) => {
    const row = await repository.find(id, activeOnly)
    if (!row) throw notFound()
    return customerJson(row)
  }
  return {
    async list() { return (await repository.list()).map(customerJson) },
    get,
    async changeStatus(id, body) {
      if (!await repository.changeStatus(id, validateStatus(body))) throw notFound()
      return get(id)
    },
    async create(body) {
      const id = await repository.create(validateCustomer(body))
      return get(id, false)
    },
    async update(id, body) {
      if (!await repository.update(id, validateCustomer(body))) throw notFound()
      return get(id)
    },
    async remove(id) {
      if (!await repository.remove(id)) throw notFound()
    },
    async restore(id) {
      if (!await repository.restore(id)) throw notFound('Deleted customer not found.')
      return get(id)
    },
  }
}
