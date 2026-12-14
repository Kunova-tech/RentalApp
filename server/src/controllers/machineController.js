import { json, readJson } from '../utils/http.js'

export function createMachineController(service) {
  return {
    async listServiceHistory(req, res, id) { json(res, 200, { data: await service.listServiceHistory(id) }) },
    async addServiceRecord(req, res, id) { json(res, 201, { data: await service.addServiceRecord(id, await readJson(req)) }) },
    async updateServiceRecord(req, res, id, recordId) {
      json(res, 200, { data: await service.updateServiceRecord(id, recordId, await readJson(req)) })
    },
    async removeServiceRecord(req, res, id, recordId) {
      await service.removeServiceRecord(id, recordId)
      res.writeHead(204)
      res.end()
    },
    async changeAvailability(req, res, id) { json(res, 200, { data: await service.changeAvailability(id, await readJson(req)) }) },
    async list(req, res) { json(res, 200, { data: await service.list() }) },
    async get(req, res, id) { json(res, 200, { data: await service.get(id) }) },
    async nextTesNo(req, res) {
      const prefix = new URL(req.url, 'http://localhost').searchParams.get('prefix')
      json(res, 200, { data: await service.nextTesNo(prefix) })
    },
    async create(req, res) { json(res, 201, { data: await service.create(await readJson(req)) }) },
    async update(req, res, id) { json(res, 200, { data: await service.update(id, await readJson(req)) }) },
    async changeCondition(req, res, id) { json(res, 200, { data: await service.changeCondition(id, await readJson(req)) }) },
    async remove(req, res, id) {
      await service.remove(id)
      res.writeHead(204)
      res.end()
    },
    async restore(req, res, id) { json(res, 200, { data: await service.restore(id) }) },
  }
}
