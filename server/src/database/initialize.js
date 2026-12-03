import { initializeCustomerSchema } from './customerSchema.js'
import { initializeMachineSchema } from './machineSchema.js'
import { initializeEmployeeSchema } from './employeeSchema.js'
import { initializeRoleSchema } from './roleSchema.js'
import { initializeProcessSchema } from './processSchema.js'
import { initializeReportSchema } from './reportSchema.js'
import { initializeProcessNumberSchema } from './processNumberSchema.js'
import { initializeMachineOptionSchema } from './machineOptionSchema.js'
import { initializeAgreementSchema } from './agreementSchema.js'
import { initializeAgreementReportSchema } from './agreementReportSchema.js'

export async function initializeDatabase(db) {
  await initializeCustomerSchema(db)
  await initializeMachineSchema(db)
  await initializeMachineOptionSchema(db)
  await initializeProcessSchema(db)
  await initializeReportSchema(db)
  await initializeProcessNumberSchema(db)
  await initializeAgreementSchema(db)
  await initializeEmployeeSchema(db)
  await initializeRoleSchema(db)
  await initializeAgreementReportSchema(db)
}
