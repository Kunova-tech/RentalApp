import { json, readJson } from '../utils/http.js'
import { validAgreementRate } from '../../../src/utils/agreementCharges.js'
import { requirePermission } from '../middleware/permissions.js'
import { agreementModule, canAccess } from '../../../src/utils/permissions.js'

const validId = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export function createAgreementRoutes(repository, processService, customerService, machineService) {
  return async (req, res, path) => {
    const defaultsMatch = path.match(/^\/api\/agreements\/defaults\/(rental|return)$/)
    if (defaultsMatch) {
      requirePermission(req.user, agreementModule(defaultsMatch[1]))
      if (req.method !== 'GET') json(res, 405, { error: 'Method not allowed.' })
      else json(res, 200, { data: await repository.defaults(defaultsMatch[1]) })
      return true
    }
    if (path === '/api/agreements/rental-options') {
      requirePermission(req.user, 'rentalAgreement', 'create')
      if (req.method !== 'GET') json(res, 405, { error: 'Method not allowed.' })
      else {
        const [customers, equipment] = await Promise.all([customerService.list(), machineService.list()])
        const companies = customers.filter((customer) => customer.status === 'enable')
          .map(({ id, name, location, company, companyNo, companyLocation }) => ({ id, name, location, company, companyNo, companyLocation }))
        const machines = equipment.filter((machine) => machine.status === 'enable' && machine.availability === 'in_stock')
          .map(({ id, unitNo, type, brand, model, frpValue, tesNo, engineNo, serialNo }) => ({ id, unitNo, type, brand, model, frpValue, tesNo, engineNo, serialNo }))
        json(res, 200, { data: { companies, machines } })
      }
      return true
    }
    if (path === '/api/agreements/process-links') {
      if (req.method !== 'GET') json(res, 405, { error: 'Method not allowed.' })
      else {
        const links = await repository.processLinks()
        const canViewProcess = canAccess(req.user, 'process')
        json(res, 200, { data: links.flatMap((link) => canAccess(req.user, agreementModule(link.kind)) ? [link]
          : canViewProcess ? [{ processId: link.processId, kind: link.kind }] : []) })
      }
      return true
    }
    const processMatch = path.match(/^\/api\/processes\/([^/]+)\/agreements$/)
    if (processMatch) {
      if (!validId(processMatch[1])) throw Object.assign(new Error('Invalid process ID.'), { status: 400 })
      if (req.method !== 'GET') json(res, 405, { error: 'Method not allowed.' })
      else {
        const agreements = await repository.forProcess(processMatch[1].toLowerCase())
        json(res, 200, { data: agreements.filter(({ kind }) => canAccess(req.user, agreementModule(kind))) })
      }
      return true
    }
    const match = path.match(/^\/api\/agreements\/([^/]+)$/)
    if (match && match[1] !== 'number') {
      if (!validId(match[1])) throw Object.assign(new Error('Invalid agreement ID.'), { status: 400 })
      const id = match[1].toLowerCase()
      if (req.method === 'GET') {
        const agreement = await repository.get(id)
        if (agreement) requirePermission(req.user, agreementModule(agreement.kind))
        json(res, 200, { data: agreement })
      } else if (req.method === 'PUT') {
        const body = await readJson(req, 1024 * 1024)
        const snapshot = body?.snapshot
        if ((body?.saveDefaults !== undefined && typeof body.saveDefaults !== 'boolean') || (body?.autoNumber !== undefined && typeof body.autoNumber !== 'boolean') || !['rental', 'return'].includes(body?.kind) || !object(snapshot) || !object(snapshot.values)
          || (body.processCompanyId !== undefined && (body.kind !== 'rental' || typeof body.processCompanyId !== 'string'))
          || (body.verifyReturns !== undefined && (body.kind !== 'return' || body.verifyReturns !== true))
          || typeof snapshot.values.no !== 'string' || !snapshot.values.no.trim() || snapshot.values.no.length > 120
          || !object(snapshot.header) || !Array.isArray(snapshot.template) || !snapshot.template.every((section) => object(section) && Array.isArray(section.fields) && section.fields.every(object))
          || !Array.isArray(snapshot.items) || !snapshot.items.length || !snapshot.items.every(object)
          || !Array.isArray(snapshot.machines) || !snapshot.machines.every(object)) {
          throw Object.assign(new Error('Invalid agreement data. Include number, fields, header and machine items.'), { status: 400 })
        }
        const invalidRateIndex = snapshot.items.findIndex((item) => !validAgreementRate(item.rate))
        if (invalidRateIndex !== -1) {
          throw Object.assign(new Error(`Enter a valid rate for equipment item ${invalidRateIndex + 1}.`), { status: 400 })
        }
        const module = agreementModule(body.kind)
        if (!canAccess(req.user, module, 'edit')) requirePermission(req.user, module, 'create')
        snapshot.values.no = snapshot.values.no.trim()
        const prepareSnapshot = body.verifyReturns ? processService.prepareReturnAgreement(snapshot)
          : body.processCompanyId === undefined ? undefined : processService.prepareRentalAgreement(snapshot, body.processCompanyId, req.user)
        const saveDefaults = body.saveDefaults && canAccess(req.user, module, 'edit')
        const saved = await repository.save(id, body.kind, snapshot, req.user.id, body.autoNumber, saveDefaults, req.user, prepareSnapshot,
          (action) => requirePermission(req.user, module, action))
        json(res, 200, { data: saved })
      } else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    if (path !== '/api/agreements/number') return false
    if (req.method === 'GET') {
      json(res, 200, { data: { number: await repository.nextNumber() } })
      return true
    }
    if (req.method !== 'POST') { json(res, 405, { error: 'Method not allowed.' }); return true }
    const body = await readJson(req)
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body?.requestId) || !['rental', 'return'].includes(body?.kind)) {
      throw Object.assign(new Error('Invalid agreement number request.'), { status: 400 })
    }
    requirePermission(req.user, agreementModule(body.kind), 'create')
    const number = await repository.reserveNumber(body.requestId.toLowerCase(), body.kind)
    json(res, 200, { data: { number } })
    return true
  }
}
