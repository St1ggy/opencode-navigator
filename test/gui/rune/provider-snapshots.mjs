import assert from 'node:assert/strict'

import { desktopUsage } from '../../../src/app/desktop-usage'
import { createNativeQuotaService } from '../../../src/features/provider-limits/server/quota-service'
import { hostUsage } from '../../fixtures/host-usage'

// Generate RPC payloads with the production readers. No host credentials or network transport.
const fixtures = {
  venice: {
    data: {
      balances: { USD: '9.81', DIEM: 0, BUNDLED_CREDITS: 6 },
      rateLimits: [{ apiModelId: 'native', rateLimits: [{ type: 'RPM', amount: 17 }] }],
    },
  },
  'zai-coding-plan': {
    success: true,
    code: 200,
    data: { limits: [{ type: 'TOKENS_LIMIT', percentage: 36, unit: 3, number: 5 }] },
  },
  'kimi-code-plan-cn': {
    limits: [{ detail: { limit: 50, remaining: 21 }, window: { duration: 5, timeUnit: 'TIME_UNIT_HOUR' } }],
  },
  'kimi-code-plan-global': {
    limits: [{ detail: { limit: 50, remaining: 29 }, window: { duration: 5, timeUnit: 'TIME_UNIT_HOUR' } }],
  },
  chutes: { subscription: true, four_hour: { cap: 8, remaining: 6 } },
  'ollama-cloud': { included: { balance_usd: 13, allowance_usd: 20 }, purchased: { balance_usd: 8.19 } },
  huggingface: { balanceUsd: 31.52 },
}

const snapshots = {}

for (const [providerID, body] of Object.entries(fixtures)) {
  const modelID = `quota-${providerID}`
  const host = {
    provider: {
      get: async () => ({ data: { id: providerID, integrationID: providerID, name: `Fixture ${providerID}` } }),
    },
    model: { list: async () => ({ data: [{ providerID, id: modelID, modelID: 'native', enabled: true }] }) },
    integration: {
      connection: {
        active: async () => ({ type: 'credential', id: `test-${providerID}`, method: 'key' }),
        resolve: async () => ({ type: 'key', key: 'synthetic-only-key' }),
      },
    },
  }
  const service = createNativeQuotaService(host, new AbortController().signal, async () => Response.json(body))

  try {
    const snapshot = await service.read({ providerID, modelID, sessionID: 'fixture' }, new AbortController().signal)

    assert.equal(snapshot.availability, 'ready', providerID)
    assert.equal(snapshot.providerId, providerID)
    assert.ok(!JSON.stringify(snapshot).includes('synthetic-only-key'))
    snapshots[modelID] = snapshot
  } finally {
    await service.dispose()
  }
}

// Renderer coverage only: the native signed-out request is tested separately.
for (const providerID of ['console', 'opencode-go']) {
  const directory = '/synthetic'
  const model = { providerID, modelID: `quota-${providerID}`, sessionID: 'fixture' }
  const data = structuredClone(hostUsage)

  for (const budget of data.budgets) {
    for (const entry of budget.models) {
      if (entry.providerID === providerID) entry.modelID = model.modelID
    }
  }
  const snapshot = desktopUsage(
    model,
    `Fixture ${providerID}`,
    directory,
    {
      data,
      location: { directory },
    },
    false,
  )

  assert.deepEqual(
    snapshot.windows.map((item) => item.remaining),
    providerID === 'console' ? [70, 15] : [80, 0, 100],
  )
  snapshots[`quota-${providerID}`] = snapshot
}

process.stdout.write(JSON.stringify(snapshots))
