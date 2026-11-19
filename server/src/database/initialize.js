import { initializeCustomerSchema } from './customerSchema.js'
import { initializeMachineSchema } from './machineSchema.js'

export async function initializeDatabase(db) {
  await initializeCustomerSchema(db)
  await initializeMachineSchema(db)
}
