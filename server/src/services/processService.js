import { randomUUID } from 'node:crypto'
import { processJson } from '../models/processModel.js'
import { processId, validateProcess } from '../validators/processValidator.js'
import { validateStatus } from '../validators/statusValidator.js'
import { findAgreementCustomer, rentalProcessPricing } from '../utils/agreementProcesses.js'
import { agreementCharges } from '../../../src/utils/agreementCharges.js'
import { formatRentalDays } from '../../../src/utils/rentalPeriod.js'

function batchEntries(body, pricing = [], linkExisting = false) {
  const invalid = () => Object.assign(new Error('Please select a company and distinct machines for the rental.'), { status: 400 })
  if (!body?.customerId || !Array.isArray(body.items) || !body.items.length) throw invalid()
  const { customerId, rentalDate, endDate } = body
  const entries = body.items.map((item, index) => ({
    id: processId(item?.id),
    ...(linkExisting && item.existingProcess === true ? { existingProcess: true } : {}),
    values: {
      ...validateProcess({
        machineId: item?.machineId, customerId,
        rentalDate: linkExisting && item?.existingProcess === true ? item.rentalDate ?? rentalDate : rentalDate,
        endDate: linkExisting && item?.existingProcess === true ? item.endDate ?? endDate : endDate,
      }),
      pricing: pricing[index],
    },
  }))
  if (new Set(entries.map(({ id }) => id)).size !== entries.length ||
      new Set(entries.map(({ values }) => values.machineId)).size !== entries.length) throw invalid()
  return entries
}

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
    async list(machineId) { return (await repository.list(machineId)).map(processJson) },
    async create(body, user) {
      const values = validateProcess(body)
      const id = randomUUID()
      await repository.save(id, values, false, user)
      return get(id)
    },
    async createBatch(body, user) {
      return repository.createBatch(batchEntries(body), user)
    },
    prepareRentalAgreement(snapshot, customerId, user, editRentalEquipment) {
      const entries = batchEntries({
        customerId, items: snapshot.items,
        rentalDate: snapshot.values.hireFrom, endDate: snapshot.values.hireTo,
      }, rentalProcessPricing(snapshot), true)
      return async (connection, savedSnapshot) => {
        const retained = new Map(editRentalEquipment ? savedSnapshot.items.filter((item) => item.process?.id)
          .map((item) => [item.process.id, item.process]) : [])
        const newProcesses = await repository.saveBatch(connection, entries.filter(({ id }) => !retained.has(id)), user)
        const processes = new Map(newProcesses.map((process) => [process.id, process]))
        return {
          ...snapshot,
          customerId: entries[0].values.customerId,
          items: snapshot.items.map(({ existingProcess: _existingProcess, ...item }, index) => {
            const id = entries[index].id
            const process = retained.get(id) ?? processes.get(id)
            return { ...item, id: process.id, machineId: process.machineId, unit: process.machine.unitNo, process }
          }),
          machines: entries.map(({ id }) => (retained.get(id) ?? processes.get(id)).machine).filter(Boolean),
        }
      }
    },
    prepareReturnAgreement(snapshot, editEquipment = false) {
      return async (connection, savedSnapshot, agreementId) => {
        if (agreementId && !snapshot.items.some((item) => item.process?.id) &&
          !savedSnapshot?.items.some((item) => item.process?.id)) {
          const { sourceRentalNumbers: _sourceRentalNumbers, ...document } = snapshot
          return document
        }
        const ids = snapshot.items.map((item) => processId(item.process?.id))
        if (new Set(ids).size !== ids.length) {
          throw Object.assign(new Error('Each returned Process can only be added once.'), { status: 400 })
        }
        const savedIds = new Set(savedSnapshot?.items.map((item) => item.process?.id))
        if (savedSnapshot && !editEquipment && (ids.length !== savedIds.size || !ids.every((id) => savedIds.has(id)))) {
          throw Object.assign(new Error('Equipment links cannot be changed on a saved Return Agreement.'), { status: 409 })
        }
        if (editEquipment && !savedSnapshot.sourceRentalId && ids.some((id) => !savedIds.has(id))) {
          throw Object.assign(new Error('Select the original Rental Agreement before adding equipment.'), { status: 409 })
        }
        const { hireFrom, hireTo } = snapshot.values
        let customerId = snapshot.customerId ?? savedSnapshot?.customerId
        if (snapshot.customerId !== undefined) {
          if (typeof snapshot.customerId !== 'string' || !snapshot.customerId) {
            throw Object.assign(new Error('Select a valid company.'), { status: 400 })
          }
          const [customers] = await connection.execute('SELECT id FROM customers WHERE id = ? AND deleted_at IS NULL', [snapshot.customerId])
          if (!customers.length) throw Object.assign(new Error('Select a valid company.'), { status: 400 })
          customerId = customers[0].id
        } else if (!customerId || snapshot.values.customer !== savedSnapshot?.values.customer) {
          customerId = await findAgreementCustomer(connection, snapshot.values.customer?.trim?.()) ?? customerId
        }
        const sourceRentalId = savedSnapshot ? savedSnapshot.sourceRentalId : snapshot.sourceRentalId?.toLowerCase()
        const pricing = rentalProcessPricing(snapshot, 'return')
        const { processes, previousReturnStates, sourceRentalNumbers } = await repository.confirmAgreementReturns(connection, {
          entries: ids.map((id, index) => ({ id, pricing: pricing[index], retained: savedIds.has(id) })),
          hireFrom, hireTo, customerId, agreementId: savedSnapshot ? agreementId : undefined, sourceRentalId,
        })
        const items = snapshot.items.map((item, index) => ({ ...item, process: processes.get(ids[index]) }))
        const terms = formatRentalDays(snapshot.values.hireFrom, snapshot.values.hireTo)
        const values = terms ? { ...snapshot.values, terms } : snapshot.values
        const { rental, total } = agreementCharges(items, values, snapshot.version >= 2, 'return')
        return { ...snapshot, sourceRentalId, sourceRentalNumbers: savedSnapshot?.sourceRentalNumbers ?? sourceRentalNumbers,
          customerId, items, values, totals: { rental, total },
          previousReturnStates: editEquipment ? Object.fromEntries(ids.map((id) => [id,
            savedIds.has(id) ? savedSnapshot.previousReturnStates?.[id] : previousReturnStates[id],
          ])) : savedSnapshot ? savedSnapshot.previousReturnStates : previousReturnStates }
      }
    },
    async update(id, body) {
      await repository.save(id, validateProcess(body), true)
      return get(id)
    },
  }
}
