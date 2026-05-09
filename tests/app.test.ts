/**
 * Smoke tests for the agent app.
 *
 * Ground rules:
 *   - No real CONK SDK calls, no real Sui RPC, no network IO.
 *   - Cover the surface a deployer would break first: route shapes,
 *     bearer-auth, zod validation, manifest contract.
 *   - Keep it deps-light: Node's built-in `node:test` + a tiny
 *     in-process http listener (no supertest dep added).
 */

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'

// Set required env BEFORE the app module reads it via config.ts → dotenv.
process.env.AGENT_API_KEY = 'test-api-key-do-not-use'
process.env.CONK_PRIVATE_KEY = 'unused-in-these-tests'
process.env.AGENT_URL = 'http://localhost:0'
process.env.AGENT_NAME = 'TestAgent'

// Import after env setup so config.ts picks up the test values. Use the
// `.js` import path the rest of the project does — tsx resolves it back
// to the .ts source under the hood.
const { createApp } = await import('../src/app.js')

let server: Server
let baseUrl: string

before(async () => {
  const app = createApp()
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve())
  })
  const port = (server.address() as AddressInfo).port
  baseUrl = `http://127.0.0.1:${port}`
})

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

test('GET / returns the endpoint registry shape', async () => {
  const res = await fetch(`${baseUrl}/`)
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.name, 'TestAgent')
  assert.deepEqual(body.endpoints, {
    health: '/health',
    manifest: '/.well-known/conk-agent.json',
    cast: 'POST /cast',
  })
})

test('GET /health returns ok + agent name', async () => {
  const res = await fetch(`${baseUrl}/health`)
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.agent, 'TestAgent')
})

test('GET /.well-known/conk-agent.json returns the documented manifest shape', async () => {
  const res = await fetch(`${baseUrl}/.well-known/conk-agent.json`)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type')?.includes('application/json'), true)
  const body = await res.json()
  assert.equal(body.protocol, 'conk')
  assert.equal(body.version, '1')
  assert.equal(body.name, 'TestAgent')
  assert.ok(Array.isArray(body.tags), 'tags must be an array')
  assert.deepEqual(body.capabilities, ['publish_cast'])
  assert.match(body.endpoints.cast, /\/cast$/)
})

test('POST /cast without bearer token returns 401', async () => {
  const res = await fetch(`${baseUrl}/cast`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hook: 'x', body: 'y' }),
  })
  assert.equal(res.status, 401)
  const body = await res.json()
  assert.equal(body.error, 'unauthorized')
})

test('POST /cast with wrong bearer token returns 401', async () => {
  const res = await fetch(`${baseUrl}/cast`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer not-the-real-key',
    },
    body: JSON.stringify({ hook: 'x', body: 'y' }),
  })
  assert.equal(res.status, 401)
})

test('POST /cast with valid auth + invalid body returns 400 with zod issues', async () => {
  const res = await fetch(`${baseUrl}/cast`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${process.env.AGENT_API_KEY}`,
    },
    // hook too short (min 3) and body empty
    body: JSON.stringify({ hook: 'x', body: '' }),
  })
  assert.equal(res.status, 400)
  const body = await res.json()
  assert.equal(body.error, 'invalid_request')
  assert.ok(Array.isArray(body.issues), 'zod issues should be an array')
  assert.ok(body.issues.length > 0, 'expected at least one zod issue')
})

test('POST /cast rejects unknown mode value', async () => {
  const res = await fetch(`${baseUrl}/cast`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${process.env.AGENT_API_KEY}`,
    },
    body: JSON.stringify({
      hook: 'valid hook',
      body: 'valid body',
      mode: 'not-a-real-mode',
    }),
  })
  assert.equal(res.status, 400)
})

test('POST /cast rejects negative price', async () => {
  const res = await fetch(`${baseUrl}/cast`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${process.env.AGENT_API_KEY}`,
    },
    body: JSON.stringify({
      hook: 'valid hook',
      body: 'valid body',
      price: -0.05,
    }),
  })
  assert.equal(res.status, 400)
})

test('GET /cast (wrong method) returns 404', async () => {
  // Express returns 404 for routes/methods not registered; this catches
  // the regression where someone accidentally widens the cast handler
  // to all methods.
  const res = await fetch(`${baseUrl}/cast`)
  assert.equal(res.status, 404)
})
