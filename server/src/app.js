import { createServer } from 'node:http'
import { createHealthController } from './controllers/healthController.js'
import { createCustomerController } from './controllers/customerController.js'
import { createMachineController } from './controllers/machineController.js'
import { createCustomerRepository } from './repositories/customerRepository.js'
import { createMachineRepository } from './repositories/machineRepository.js'
import { createHealthRepository } from './repositories/healthRepository.js'
import { createCustomerService } from './services/customerService.js'
import { createMachineService } from './services/machineService.js'
import { createCustomerRoutes } from './routes/customerRoutes.js'
import { createMachineRoutes } from './routes/machineRoutes.js'
import { handleError } from './middleware/errorHandler.js'
import { json } from './utils/http.js'
import { createAccountService } from './services/accountService.js'
import { createAccountRoutes } from './routes/accountRoutes.js'
import { createProcessRepository } from './repositories/processRepository.js'
import { createProcessService } from './services/processService.js'
import { createProcessRoutes } from './routes/processRoutes.js'
import { createReportRepository } from './repositories/reportRepository.js'
import { createReportRoutes } from './routes/reportRoutes.js'
import { createMachineOptionRoutes } from './routes/machineOptionRoutes.js'
import { createMachineOptionRepository } from './repositories/machineOptionRepository.js'
import { createAgreementRepository } from './repositories/agreementRepository.js'
import { createAgreementRoutes } from './routes/agreementRoutes.js'
import { createAgreementReportRoutes } from './routes/agreementReportRoutes.js'
import { createAgreementReportRepository } from './repositories/agreementReportRepository.js'
import { createRoleService } from './services/roleService.js'
import { createRoleRoutes } from './routes/roleRoutes.js'
import { authorizeBusinessRequest } from './middleware/permissions.js'

export function createApp(db, { authenticate, processDebug = process.env.PROCESS_DEBUG === 'true' } = {}) {
  const accounts = createAccountService(db)
  const accountRoutes = createAccountRoutes(accounts, processDebug)
  const requireUser = authenticate || ((req) => accounts.authenticate(req))
  const roleRoutes = createRoleRoutes(createRoleService(db, processDebug))
  const health = createHealthController(createHealthRepository(db))
  const customerService = createCustomerService(createCustomerRepository(db))
  const machineService = createMachineService(createMachineRepository(db))
  const customerRoutes = createCustomerRoutes(createCustomerController(customerService))
  const machineRoutes = createMachineRoutes(createMachineController(machineService))
  const processService = createProcessService(createProcessRepository(db))
  const processRoutes = createProcessRoutes(processService)
  const reportRoutes = createReportRoutes(createReportRepository(db))
  const machineOptionRoutes = createMachineOptionRoutes(createMachineOptionRepository(db))
  const agreementRoutes = createAgreementRoutes(createAgreementRepository(db), processService, customerService, machineService)
  const agreementReportRoutes = createAgreementReportRoutes(createAgreementReportRepository(db))

  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname
      if (req.method === 'GET' && path === '/api/health') return await health(req, res)
      if (await accountRoutes(req, res, path)) return
      req.user = { ...await requireUser(req), processDebug }
      if (await roleRoutes(req, res, path)) return
      authorizeBusinessRequest(req, path)
      if (await agreementReportRoutes(req, res, path)) return
      if (await agreementRoutes(req, res, path)) return
      if (await machineOptionRoutes(req, res, path)) return
      if (await customerRoutes(req, res, path)) return
      if (await machineRoutes(req, res, path)) return
      if (await processRoutes(req, res, path)) return
      if (await reportRoutes(req, res, path)) return
      json(res, 404, { error: 'API endpoint not found.' })
    } catch (error) {
      handleError(res, error)
    }
  })
}
