import { initializeCustomerSchema } from './customerSchema.js'
import { initializeMachineSchema } from './machineSchema.js'
import { initializeEmployeeSchema } from './employeeSchema.js'

export async function initializeDatabase(db) {
  await initializeCustomerSchema(db)
  await initializeMachineSchema(db)
  await initializeEmployeeSchema(db)
}
