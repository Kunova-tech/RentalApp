import { json, readJson } from '../utils/http.js'
import { agreementCharges, validAgreementRate } from '../../../src/utils/agreementCharges.js'
import { requirePermission } from '../middleware/permissions.js'
import { agreementModule, canAccess, canSaveAgreementDefaults } from '../../../src/utils/permissions.js'
import { agreedProcesses, returnAgreementValues } from '../../../src/utils/processAgreements.js'
import { rentalAgreementDateError } from '../../../src/utils/rentalPeriod.js'

const validId = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const validLayout = (layout) => object(layout) && object(layout.header) && Array.isArray(layout.template) &&
  layout.template.every((section) => object(section) && Array.isArray(section.fields) && section.fields.every(object))
const agreementCompany = ({ id, name, location, company, companyNo, companyLocation }) =>
  ({ id, name, location, company, companyNo, companyLocation })
const agreementMachine = ({ id, unitNo, type, brand, model, frpValue, tesNo, engineNo, serialNo }) =>
  ({ id, unitNo, type, brand, model, frpValue, tesNo, engineNo, serialNo })

export function createAgreementRoutes(repository, processService, customerService, machineService) {
  return async (req, res, path) => {
    const defaultsMatch = path.match(/^\/api\/agreements\/defaults\/(rental|return)$/)
    if (defaultsMatch) {
      const kind = defaultsMatch[1]
      requirePermission(req.user, agreementModule(kind))
      if (req.method === 'GET') {
        const defaults = await repository.defaults(kind)
        const rentalLayout = !defaults && kind === 'return' ? await repository.defaults('rental') : null
        json(res, 200, { data: defaults ?? (rentalLayout ? { template: rentalLayout.template, header: {} } : null) })
      }
      else if (req.method === 'PUT') {
        if (!canSaveAgreementDefaults(req.user, kind)) {
          throw Object.assign(new Error('You do not have permission to save the default agreement layout.'), { status: 403 })
        }
        const configuration = await readJson(req, 1024 * 1024)
        if (!validLayout(configuration)) throw Object.assign(new Error('Invalid agreement layout.'), { status: 400 })
        await repository.saveDefaults(kind, configuration, req.user.id)
        json(res, 200, { data: null })
      } else json(res, 405, { error: 'Method not allowed.' })
      return true
    }
    if (path === '/api/agreements/rental-options') {
      requirePermission(req.user, 'rentalAgreement', 'create')
      if (req.method !== 'GET') json(res, 405, { error: 'Method not allowed.' })
      else {
        const [customers, equipment, processes, links] = await Promise.all([
          customerService.list(), machineService.list(), processService.list(), repository.processLinks(),
        ])
        const companies = customers.filter((customer) => customer.status === 'enable')
          .map(agreementCompany)
        const machines = equipment.filter((machine) => machine.status === 'enable' && machine.availability === 'in_stock')
          .map(agreementMachine)
        const companyIds = new Set(companies.map(({ id }) => id))
        const linkedIds = new Set(links.filter(({ kind }) => kind === 'rental').map(({ processId }) => processId))
        const rentals = processes.filter(({ id, status, returnedAt, customerId }) =>
          status === 'enable' && !returnedAt && companyIds.has(customerId) && !linkedIds.has(id))
          .map(({ id, processNumber, customerId, machine, rentalDate, endDate, price, rate, rateUnit }) =>
            ({ id, processNumber, customerId, machine: agreementMachine(machine), rentalDate, endDate, price, rate, rateUnit }))
        json(res, 200, { data: { companies, machines, rentals } })
      }
      return true
    }
    if (path === '/api/agreements/return-options') {
      requirePermission(req.user, 'returnAgreement', 'create')
      if (req.method !== 'GET') json(res, 405, { error: 'Method not allowed.' })
      else {
        const [processes, links, customers] = await Promise.all([processService.list(), repository.processLinks(), customerService.list()])
        const returns = agreedProcesses(processes, links).map(({ id, processNumber, customerId, customer, machine, rentalDate, endDate }) =>
          ({ id, processNumber, customerId, customer, machine: agreementMachine(machine), rentalDate, endDate }))
        const companyIds = new Set(returns.map(({ customerId }) => customerId))
        const companies = customers.filter(({ id }) => companyIds.has(id)).map(agreementCompany)
        json(res, 200, { data: { companies, returns } })
      }
      return true
    }
    const returnSource = path.match(/^\/api\/agreements\/return-source\/([^/]+)$/)
    if (returnSource) {
      requirePermission(req.user, 'returnAgreement', 'create')
      if (req.method !== 'GET') { json(res, 405, { error: 'Method not allowed.' }); return true }
      if (!validId(returnSource[1])) throw Object.assign(new Error('Invalid process ID.'), { status: 400 })
      const id = returnSource[1].toLowerCase()
      const [process, links] = await Promise.all([processService.get(id), repository.forProcess(id)])
      const rental = links.find(({ kind }) => kind === 'rental')
      const source = process.returnedAt && rental && !links.some(({ kind }) => kind === 'return') && await repository.get(rental.id)
      const item = source && source.snapshot.items.find((row) => row.process?.id === id)
      if (!item) throw Object.assign(new Error('This Process is no longer available for a Return Agreement.'), { status: 409 })
      const machine = source.snapshot.machines?.find(({ unitNo }) => unitNo === item.unit) ?? item.process.machine ?? process.machine
      const { unit, title, rate, per, qty } = item
      const { amounts } = agreementCharges(source.snapshot.items, source.snapshot.values, source.snapshot.version >= 2)
      const rentalAmount = item.process.price ?? amounts[source.snapshot.items.indexOf(item)]
      json(res, 200, { data: { kind: 'rental', snapshot: {
        values: returnAgreementValues(source.snapshot),
        items: [{ unit: unit || machine.unitNo, title, rate, per, qty, rentalAmount, process: { id } }],
        machines: [agreementMachine(machine)],
      } } })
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
          || !validLayout(snapshot)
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
        if (body.kind === 'rental' && rentalAgreementDateError(snapshot.values)) {
          throw Object.assign(new Error('Enter a valid hire start date and, if provided, a valid end date.'), { status: 400 })
        }
        snapshot.values.no = snapshot.values.no.trim()
        const prepareSnapshot = body.verifyReturns ? processService.prepareReturnAgreement(snapshot)
          : body.processCompanyId === undefined ? undefined : processService.prepareRentalAgreement(snapshot, body.processCompanyId, req.user)
        const saveDefaults = body.saveDefaults && canSaveAgreementDefaults(req.user, body.kind)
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
