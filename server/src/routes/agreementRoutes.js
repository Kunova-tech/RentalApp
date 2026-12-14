import { json, readJson } from '../utils/http.js'
import { agreementCharges, validAgreementRate } from '../../../src/utils/agreementCharges.js'
import { requirePermission } from '../middleware/permissions.js'
import { agreementModule, canAccess, canSaveAgreementDefaults } from '../../../src/utils/permissions.js'
import { agreedProcesses, malaysiaDate, returnAgreementValues } from '../../../src/utils/processAgreements.js'
import { formatRentalDays, rentalAgreementDateError } from '../../../src/utils/rentalPeriod.js'

const validId = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const validLayout = (layout) => object(layout) && object(layout.header) && Array.isArray(layout.template) &&
  layout.template.every((section) => object(section) && Array.isArray(section.fields) && section.fields.every(object))
const agreementCompany = ({ id, name, location, company, companyNo, companyLocation }) =>
  ({ id, name, location, company, companyNo, companyLocation })
const agreementMachine = ({ id, unitNo, type, brand, model, frpValue, tesNo, engineNo, serialNo }) =>
  ({ id, unitNo, type, brand, model, frpValue, tesNo, engineNo, serialNo })
const canReissueReturn = (deletedLinks, rentalId, processId) =>
  deletedLinks.has(`${rentalId}:${processId}`) || deletedLinks.has(`:${processId}`)
const canStartReturn = (process, today) => process?.status === 'enable' &&
  (process.returnedAt || Boolean(process.rentalDate && process.rentalDate <= today))

export function createAgreementRoutes(repository, processService, customerService, machineService) {
  return async (req, res, path) => {
    const defaultsMatch = path.match(/^\/api\/agreements\/defaults\/(rental|return)$/)
    if (defaultsMatch) {
      const kind = defaultsMatch[1]
      requirePermission(req.user, agreementModule(kind))
      if (req.method === 'GET') json(res, 200, { data: await repository.defaults(kind) })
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
      if (!canAccess(req.user, 'rentalAgreement', 'edit')) requirePermission(req.user, 'rentalAgreement', 'create')
      if (req.method !== 'GET') json(res, 405, { error: 'Method not allowed.' })
      else {
        const [customers, equipment, processes, links] = await Promise.all([
          customerService.list(), machineService.list(), processService.list(), repository.processLinks(),
        ])
        const companies = customers.filter((customer) => customer.status === 'enable')
          .map(agreementCompany)
        const machines = equipment.filter((machine) => machine.availability === 'in_stock')
          .map(agreementMachine)
        const linkedIds = new Set(links.filter(({ kind }) => kind === 'rental').map(({ processId }) => processId))
        const rentals = processes.filter(({ id, status, returnedAt }) =>
          status === 'enable' && !returnedAt && !linkedIds.has(id))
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
        const [processes, links, customers, deletedLinks] = await Promise.all([
          processService.list(), repository.processLinks(), customerService.list(), repository.deletedReturnLinks(),
        ])
        const today = malaysiaDate()
        const candidates = agreedProcesses(processes, links)
        const eligible = candidates.filter((process) => canStartReturn(process, today))
        const returns = eligible.map(({ id, processNumber, customerId, customer, machine, rentalDate, endDate }) =>
          ({ id, processNumber, customerId, customer, machine: agreementMachine(machine), rentalDate, endDate }))
        const companyIds = new Set(returns.map(({ customerId }) => customerId))
        const companies = customers.filter(({ id, status }) => status === 'enable' || companyIds.has(id)).map(agreementCompany)
        const available = new Map(candidates.filter(({ status }) => status === 'enable').map((process) => [process.id, process]))
        const sourceRentals = new Map()
        for (const { id, kind, number, processId } of links) {
          const process = available.get(processId)
          if (kind !== 'rental' || !process || (process.returnedAt && !canReissueReturn(deletedLinks, id, processId))) continue
          const startsOn = process.rentalDate > today && !process.returnedAt ? process.rentalDate : null
          if (!startsOn && !canStartReturn(process, today)) continue
          const source = sourceRentals.get(id) ?? { id, number, count: 0, customer: process.customer?.company || process.customer?.name || '' }
          if (!startsOn) source.count += 1
          else if (!source.startsOn || startsOn < source.startsOn) source.startsOn = startsOn
          sourceRentals.set(id, source)
        }
        json(res, 200, { data: { companies, returns, sourceRentals: [...sourceRentals.values()] } })
      }
      return true
    }
    const returnRental = path.match(/^\/api\/agreements\/return-rental\/([^/]+)$/)
    if (returnRental) {
      requirePermission(req.user, 'returnAgreement', 'create')
      if (req.method !== 'GET') { json(res, 405, { error: 'Method not allowed.' }); return true }
      if (!validId(returnRental[1])) throw Object.assign(new Error('Invalid agreement ID.'), { status: 400 })
      const [rental, processes, links, deletedLinks] = await Promise.all([
        repository.get(returnRental[1].toLowerCase()), processService.list(), repository.processLinks(), repository.deletedReturnLinks(),
      ])
      const snapshot = rental?.kind === 'rental' ? rental.snapshot : null
      const currentProcesses = new Map(processes.map((process) => [process.id, process]))
      const documented = new Set(links.filter(({ kind }) => kind === 'return').map(({ processId }) => processId))
      const charges = snapshot && agreementCharges(snapshot.items, snapshot.values, snapshot.version >= 2)
      const today = malaysiaDate()
      const lines = snapshot?.items.map((line, index) => {
        const id = line.process?.id
        const process = currentProcesses.get(id)
        const machine = agreementMachine(snapshot.machines?.find(({ unitNo }) => unitNo === line.unit) ?? line.process?.machine ?? process?.machine ?? {})
        const item = { id, machineId: machine.id, unit: machine.unitNo || line.unit, title: line.title,
          rate: line.rate, per: line.per, qty: line.qty, process: { id, processNumber: process?.processNumber ?? line.process?.processNumber } }
        const reissue = process?.status === 'enable' && process.returnedAt && !documented.has(id) && canReissueReturn(deletedLinks, rental.id, id)
        const status = reissue ? 'reissue' : documented.has(id) || process?.returnedAt ? 'returned' : canStartReturn(process, today) ? 'pending' : 'unavailable'
        const startsOn = status === 'unavailable' && process?.status === 'enable' && process.rentalDate > today ? process.rentalDate : null
        return { machine, item, amount: charges.amounts[index], status, startsOn }
      }) ?? []
      const equipment = lines.filter(({ status }) => status === 'pending' || status === 'reissue').map(({ machine, item }) => ({ machine, item }))
      const previewItem = equipment[0] ?? lines.find(({ startsOn }) => startsOn)
      if (!previewItem) throw Object.assign(new Error('There is no equipment left to return on this rental agreement.'), { status: 409 })
      const { customer, deliveryDate, hireFrom, hireTo, mobDemob } = snapshot.values
      const values = { ...returnAgreementValues(snapshot), deliveryDate, hireFrom, hireTo, terms: formatRentalDays(hireFrom, hireTo) }
      const customerId = snapshot.customerId ?? currentProcesses.get(previewItem.item.id).customerId
      const summary = { number: rental.number || snapshot.values.no, customer, createdAt: rental.createdAt, hireFrom, hireTo,
        equipment: lines, rental: snapshot.totals?.rental ?? charges.rental, mobDemob, total: snapshot.totals?.total ?? charges.total }
      json(res, 200, { data: { values, customerId, equipment, summary } })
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
      const source = rental && !links.some(({ kind }) => kind === 'return') && await repository.get(rental.id)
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
    const equipmentLock = path.match(/^\/api\/agreements\/([^/]+)\/lock-equipment$/)
    if (equipmentLock) {
      requirePermission(req.user, 'agreement')
      if (req.method !== 'POST') { json(res, 405, { error: 'Method not allowed.' }); return true }
      const body = await readJson(req)
      if (!validId(equipmentLock[1]) || !validId(body?.token)) {
        throw Object.assign(new Error('Invalid equipment editing session.'), { status: 400 })
      }
      await repository.closeEquipmentEdit(equipmentLock[1].toLowerCase(), body.token, req.user.id)
      json(res, 200, { data: null })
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
          || (body.equipmentEditToken !== undefined && (!validId(body.equipmentEditToken) ||
            (body.kind === 'rental' ? !body.processCompanyId : body.verifyReturns !== true)))
          || body.editRentalEquipment !== undefined
          || (body.verifyReturns !== undefined && (body.kind !== 'return' || body.verifyReturns !== true))
          || (snapshot?.sourceRentalId !== undefined && (body.kind !== 'return' || !validId(snapshot.sourceRentalId)))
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
        const isReturn = body.kind === 'return'
        const dateError = rentalAgreementDateError(snapshot.values, isReturn, isReturn ? malaysiaDate() : undefined)
        if (dateError === 'agreement.returnHireToFuture') {
          throw Object.assign(new Error('Hire To cannot be later than today on a Return Agreement.'), {
            status: 400, fields: { hireTo: dateError },
          })
        }
        if (dateError) {
          const message = isReturn ? 'Enter valid Hire From and Hire To dates. Hire To must be on or after Hire From.'
            : 'Enter a valid hire start date and, if provided, a valid end date.'
          throw Object.assign(new Error(message), { status: 400 })
        }
        snapshot.values.no = snapshot.values.no.trim()
        const prepareSnapshot = body.verifyReturns ? processService.prepareReturnAgreement(snapshot, Boolean(body.equipmentEditToken))
          : body.processCompanyId === undefined ? undefined : processService.prepareRentalAgreement(snapshot, body.processCompanyId, req.user, Boolean(body.equipmentEditToken))
        const saveDefaults = body.saveDefaults && canSaveAgreementDefaults(req.user, body.kind)
        const saved = await repository.save(id, body.kind, snapshot, req.user.id, body.autoNumber, saveDefaults, req.user, prepareSnapshot,
          (action) => requirePermission(req.user, module, action), body.equipmentEditToken,
          body.kind === 'return' && !body.verifyReturns ? processService.prepareReturnAgreement(snapshot) : undefined)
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
