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

export function createApp(db) {
  const health = createHealthController(createHealthRepository(db))
  const customerService = createCustomerService(createCustomerRepository(db))
  const machineService = createMachineService(createMachineRepository(db))
  const customerRoutes = createCustomerRoutes(createCustomerController(customerService))
  const machineRoutes = createMachineRoutes(createMachineController(machineService))

  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname
      if (req.method === 'GET' && path === '/api/health') return await health(req, res)
      if (await customerRoutes(req, res, path)) return
      if (await machineRoutes(req, res, path)) return
      json(res, 404, { error: 'API endpoint not found.' })
    } catch (error) {
      handleError(res, error)
    }
  })
}
