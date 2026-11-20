import assert from 'node:assert/strict'
import test from 'node:test'
import { customerApi } from '../../src/api/customerApi.js'

test('frontend client uses API methods, JSON bodies and server-generated IDs', async (t) => {
  const calls = []
  const customer = { id: '00000000-0000-4000-8000-000000000020', company: 'Company' }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, ...options })
    return options.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ data: customer })
  })
  const controller = new AbortController()
  assert.deepEqual(await customerApi.list(controller.signal), customer)
  assert.equal(calls[0].signal, controller.signal)
  assert.deepEqual(await customerApi.create({ company: 'Company' }), customer)
  assert.equal(calls[1].method, 'POST')
  assert.equal(calls[1].headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(calls[1].body), { company: 'Company' })
  await customerApi.update(customer.id, { company: 'Updated' })
  assert.equal(calls[2].url, '/api/customers/00000000-0000-4000-8000-000000000020')
  assert.equal(calls[2].method, 'PUT')
  assert.equal(await customerApi.remove(customer.id), null)
  await customerApi.restore(customer.id)
  assert.equal(calls[4].url, '/api/customers/00000000-0000-4000-8000-000000000020/restore')
  assert.equal(calls[4].method, 'POST')
})

test('frontend client propagates validation, database failure and network failure for form handling', async (t) => {
  const fields = { company: 'error.company' }
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Invalid', fields }, { status: 400 }))
  await assert.rejects(customerApi.create({}), (error) => error.status === 400 && error.fields.company === fields.company)
  mock.mock.mockImplementation(async () => Response.json({ error: 'Internal server error.' }, { status: 500 }))
  await assert.rejects(customerApi.update('00000000-0000-4000-8000-000000000001', {}), (error) => error.status === 500)
  mock.mock.mockImplementation(async () => { throw new TypeError('Failed to fetch') })
  await assert.rejects(customerApi.list(), /Failed to fetch/)
})
