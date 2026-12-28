import { expect, test } from 'bun:test'

import { normalizeProviderQuota } from '../src/entities/provider-limit'
import { readAnthropicQuota } from '../src/features/provider-limits/server/anthropic-quotas'
import { readFireworksQuota } from '../src/features/provider-limits/server/fireworks-quotas'
import { readOpenRouterQuota } from '../src/features/provider-limits/server/openrouter-quotas'
import { readNativeRest } from '../src/features/provider-limits/server/rest-balances'

import type { NativeQuotaRequest } from '../src/features/provider-limits/server/native-context'

function request(canonical: string, respond: (url: URL) => object | Response) {
  const calls: { url: URL; headers: Headers; redirect?: RequestRedirect }[] = []
  const fetcher = Object.assign(
    async (url: string | URL | Request, init?: RequestInit) => {
      const target = new URL(String(url))

      calls.push({ url: target, headers: new Headers(init?.headers), redirect: init?.redirect })
      const value = respond(target)

      return value instanceof Response ? value : Response.json(value)
    },
    { preconnect() {} },
  ) as typeof fetch
  const input = {
    canonical,
    model: { providerID: canonical, modelID: 'selected-model', sessionID: 'session' },
    apiModelID: 'native-model',
    provider: { id: canonical, integrationID: canonical, name: 'Synthetic provider' },
    connectionID: 'credential:synthetic',
    credential: { type: 'key', key: 'synthetic-token' },
    token: 'synthetic-token',
    signal: new AbortController().signal,
    fetcher,
  } as NativeQuotaRequest

  return { input, calls }
}

test('Ollama Cloud separates purchased credits and uses exact included period boundaries', async () => {
  const period = { from: '2026-10-15T09:30:00Z', until: '2026-11-15T09:30:00Z' }
  const h = request('ollama-cloud', () => ({
    included: { balance_usd: 72.5, allowance_usd: 100, period },
    purchased: { balance_usd: 0 },
  }))
  const value = normalizeProviderQuota((await readNativeRest(h.input))!)

  expect(h.calls[0].url.href).toBe('https://ollama.com/api/balance')
  expect(h.calls[0].headers.get('authorization')).toBe('Bearer synthetic-token')
  expect(value.balances).toMatchObject([
    { amount: '72.5', unit: 'USD' },
    { amount: '0', unit: 'USD' },
  ])
  expect(value.windows).toMatchObject([
    {
      scope: 'connection',
      total: 100,
      remaining: 72.5,
      durationMinutes: 44_640,
      resetsAt: Date.parse(period.until) / 1000,
    },
  ])
})

test('legacy Ollama Cloud windows preserve zero and omit invalid readings', async () => {
  const h = request('ollama-cloud', () => ({
    included: { session: { remaining_percent: 0, resets_at: 'bad' }, weekly: { remaining_percent: 40 } },
  }))
  const value = normalizeProviderQuota((await readNativeRest(h.input))!)

  expect(value.windows).toMatchObject([
    { remaining: 0, unit: '%' },
    { remaining: 40, unit: '%' },
  ])
  expect(value.windows[0].resetsAt).toBeUndefined()
  expect(value.windows[0].durationMinutes).toBeUndefined()
  const empty = request('ollama-cloud', () => ({
    included: { session: { remaining_percent: 101 }, weekly: { remaining_percent: null } },
  }))

  expect(await readNativeRest(empty.input)).toMatchObject({ availability: 'unavailable', windows: [] })
})

test('Kimi Code reads the summary and nested limits without assuming a weekly allowance', async () => {
  const h = request('kimi-for-coding', () => ({
    usage: { limit: '100', used: '0' },
    limits: [
      {
        window: { duration: 300, timeUnit: 'TIME_UNIT_MINUTE' },
        detail: { limit: 20, remaining: 5, resetTime: '2026-12-24T08:00:00Z' },
      },
      { limit: 0, used: 0 },
      { limit: 10 },
      { limit: 5, remaining: 6 },
      { limit: 5, used: 2, remaining: 4 },
    ],
  }))
  const value = normalizeProviderQuota((await readNativeRest(h.input))!)

  expect(h.calls[0].url.href).toBe('https://api.kimi.com/coding/v1/usages')
  expect(h.calls[0].headers.get('authorization')).toBe('Bearer synthetic-token')
  expect(value.windows).toMatchObject([
    { remaining: 100, scope: 'connection' },
    { remaining: 25, durationMinutes: 300, resetsAt: Date.parse('2026-12-24T08:00:00Z') / 1000 },
  ])
  expect(value.windows[0].durationMinutes).toBeUndefined()
})

test.each([
  ['zai-coding-plan', 'api.z.ai'],
  ['zhipuai-coding-plan', 'open.bigmodel.cn'],
])('GLM %s uses only its own region', async (id, host) => {
  const h = request(id, () => ({
    success: true,
    code: 200,
    data: {
      limits: [
        { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 35, nextResetTime: 1_800_000_000_000 },
        { type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 100 },
        { type: 'TIME_LIMIT', percentage: 4 },
        { type: 'TOKENS_LIMIT', percentage: 101 },
      ],
    },
  }))

  h.input.canonical = 'zai'
  const value = normalizeProviderQuota((await readNativeRest(h.input))!)

  expect(h.calls[0].url.href).toBe(`https://${host}/api/monitor/usage/quota/limit`)
  expect(h.calls[0].headers.get('authorization')).toBe('synthetic-token')
  expect(value.windows).toMatchObject([
    { remaining: 65, scope: 'connection', durationMinutes: 300, resetsAt: 1_800_000_000 },
    { remaining: 0, durationMinutes: 10_080 },
  ])
  h.input.provider.settings = { baseURL: host === 'api.z.ai' ? 'https://open.bigmodel.cn' : 'https://api.z.ai' }
  expect(await readNativeRest(h.input)).toBeUndefined()
  expect(h.calls).toHaveLength(1)
})

test('Venice separates key balances from exact native model capacities', async () => {
  const entry = {
    apiModelId: 'native-model',
    rateLimits: [
      { type: 'RPM', amount: 5 },
      { type: 'TPM', amount: 0 },
      { type: 'RPD', amount: 120 },
      { type: 'unknown', amount: 50 },
    ],
  }
  const h = request('venice', () => ({
    data: {
      balances: { USD: '2.3000', DIEM: 0, BUNDLED_CREDITS: 4 },
      rateLimits: [{ apiModelId: 'selected-model', rateLimits: [{ type: 'RPM', amount: 999 }] }, entry],
    },
  }))
  const result = normalizeProviderQuota((await readNativeRest(h.input))!)

  expect(h.calls[0].url.href).toBe('https://api.venice.ai/api/v1/api_keys/rate_limits')
  expect(h.calls[0].headers.get('authorization')).toBe('Bearer synthetic-token')
  expect(h.calls[0].redirect).toBe('error')
  expect(result.balances).toMatchObject([
    { scope: 'key', unit: 'USD', amount: '2.3000' },
    { scope: 'key', unit: 'DIEM', amount: '0' },
    { scope: 'key', unit: 'BUNDLED_CREDITS', amount: '4' },
  ])
  expect(result.windows).toMatchObject([
    { modelID: 'selected-model', total: 5, unit: 'requests/min' },
    { total: 0, unit: 'tokens/min' },
    { total: 120, unit: 'requests/day' },
  ])
  expect(result.windows.every((row) => row.kind === 'configured_limit' && row.remaining === undefined)).toBe(true)
  const ambiguous = request('venice', () => ({ data: { balances: { USD: null }, rateLimits: [entry, entry] } }))

  expect(await readNativeRest(ambiguous.input)).toMatchObject({
    availability: 'unavailable',
    windows: [],
    balances: [],
  })
})

test.each(['ollama-cloud', 'chutes', 'kimi-for-coding', 'zai', 'venice'])(
  '%s rejects foreign keys, overrides and local endpoints',
  async (id) => {
    const h = request(id, () => ({}))
    const { provider } = h.input

    for (const change of [
      { integrationID: 'ollama' },
      { id: 'ollama' },
      { settings: { baseURL: 'http://localhost:11434' } },
      { settings: { baseURL: 'https://ollama.com.example.org/v1' } },
      { settings: { baseURL: '' } },
    ]) {
      expect(await readNativeRest({ ...h.input, provider: { ...provider, ...change } })).toBeUndefined()
    }
    expect(h.calls).toHaveLength(0)
  },
)

test('Chutes reports subscription windows for the connection and excludes uncapped or incomplete periods', async () => {
  const four = { remaining: 1.5, cap: 2, reset_at: '2026-12-24T08:00:00+00:00' }
  const monthly = { remaining: 0, cap: 50 }
  const h = request('chutes', () => ({ subscription: true, four_hour: four, monthly }))
  const value = normalizeProviderQuota((await readNativeRest(h.input))!)

  expect(h.calls[0].url.href).toBe('https://api.chutes.ai/users/me/subscription_usage')
  expect(value.windows).toMatchObject([
    { remaining: 75, durationMinutes: 240, scope: 'connection', resetsAt: Date.parse(four.reset_at) / 1000 },
    { remaining: 0, scope: 'connection' },
  ])
  expect(value.windows[1].durationMinutes).toBeUndefined()
  expect(() => normalizeProviderQuota({ ...value, connectionID: undefined })).toThrow()
  const custom = request('chutes', () => ({
    subscription: true,
    four_hour: four,
    monthly: { ...monthly, uncapped: true },
  }))
  const result = await readNativeRest(custom.input)

  expect(result?.windows).toHaveLength(1)
  const missing = request('chutes', () => ({ subscription: true, four_hour: { cap: 10 } }))

  expect(await readNativeRest(missing.input)).toMatchObject({ availability: 'unavailable', windows: [] })
})

test.each([
  [
    'deepseek',
    'https://api.deepseek.com/user/balance',
    { balance_infos: [{ currency: 'USD', total_balance: '2' }] },
    'USD',
    '2',
  ],
  [
    'moonshotai',
    'https://api.moonshot.ai/v1/users/me/balance',
    { code: 0, data: { available_balance: 3 } },
    'USD',
    '3',
  ],
  [
    'moonshotai-cn',
    'https://api.moonshot.cn/v1/users/me/balance',
    { code: 0, data: { available_balance: 4 } },
    'CNY',
    '4',
  ],
  [
    'siliconflow',
    'https://api.siliconflow.com/v1/user/info',
    { status: true, data: { totalBalance: '5' } },
    undefined,
    '5',
  ],
  [
    'novita-ai',
    'https://api.novita.ai/openapi/v1/billing/balance/detail',
    { availableBalance: '15000' },
    'USD',
    '1.5000',
  ],
  ['poe', 'https://api.poe.com/usage/current_balance', { current_point_balance: 100 }, 'points', '100'],
  ['aihubmix', 'https://aihubmix.com/api/user/self', { success: true, data: { quota: 500_000 } }, 'USD', '1.000000'],
] as const)('%s uses its documented read endpoint and native units', async (canonical, url, body, unit, amount) => {
  const h = request(canonical, () => body)
  const value = normalizeProviderQuota((await readNativeRest(h.input))!)

  expect(h.calls).toHaveLength(1)
  expect(h.calls[0].url.href).toBe(url)
  expect(h.calls[0].redirect).toBe('error')
  expect(h.calls[0].headers.get('authorization')).toBe('Bearer synthetic-token')
  expect(value.balances?.[0]).toMatchObject({ amount, ...(unit && { unit }) })

  if (!unit) expect(value.balances?.[0].unit).toBeUndefined()

  expect(JSON.stringify(value)).not.toContain('synthetic-token')
})

test('native balance credentials are never sent to provider APIs for a custom gateway', async () => {
  const h = request('deepseek', () => {
    throw new Error('Must not fetch')
  })

  h.input.provider.settings = { baseURL: 'https://synthetic-gateway.example/v1' }
  expect(await readNativeRest(h.input)).toBeUndefined()
  expect(h.calls).toHaveLength(0)
})

test('MiniMax chooses subscription and balance endpoints using the official credential rule', async () => {
  const h = request('minimax', (url) =>
    url.pathname === '/account/query_balance'
      ? { available_amount: '1.25', base_resp: { status_code: 0 } }
      : {
          model_remains: [
            { model_name: 'native-model', current_interval_total_count: 100, current_interval_remaining_percent: 75 },
          ],
        },
  )

  expect((await readNativeRest(h.input))?.windows[0]).toMatchObject({ used: 25, remaining: 75 })
  h.input.token = 'sk-api-synthetic'
  expect((await readNativeRest(h.input))?.balances?.[0]).toMatchObject({ amount: '1.25' })
  expect(h.calls.map((entry) => entry.url.pathname)).toEqual(['/v1/token_plan/remains', '/account/query_balance'])
})

test('NanoGPT associates subscription tokens with its subscription-only catalog and preserves exhausted counters', async () => {
  const h = request('nano-gpt', (url) => {
    if (url.pathname === '/api/check-balance') return { usd_balance: '0', nano_balance: '0' }

    if (url.pathname === '/api/subscription/v1/models') return { data: [{ id: 'native-model' }] }

    return {
      active: true,
      routing: { recommendedMode: 'unavailable' },
      limits: { dailyInputTokens: 100 },
      dailyInputTokens: { used: 100, remaining: 0, resetAt: 1_800_000_000_000 },
    }
  })
  const value = normalizeProviderQuota((await readNativeRest(h.input))!)

  expect(value.windows[0]).toMatchObject({
    total: 100,
    used: 100,
    remaining: 0,
    unit: 'tokens',
    resetsAt: 1_800_000_000,
  })
  h.input.apiModelID = 'uncovered-model'
  expect((await readNativeRest(h.input))?.windows).toHaveLength(0)
})

test('NanoGPT subscription failures do not discard a separately reported account balance', async () => {
  const h = request('nano-gpt', (url) =>
    url.pathname === '/api/check-balance' ? { usd_balance: '2' } : new Response('', { status: 403 }),
  )
  const value = await readNativeRest(h.input)

  expect(value?.availability).toBe('ready')
  expect(value?.balances?.[0]).toMatchObject({ amount: '2', unit: 'USD' })
  expect(value?.windows).toHaveLength(0)
})

test('Anthropic configured model limits follow pagination and do not invent remaining capacity', async () => {
  const h = request('anthropic', (url) =>
    url.searchParams.has('page')
      ? {
          data: [
            {
              id: 'limit',
              group: { type: 'model_group' },
              models: ['native-model'],
              limits: [{ type: 'requests_per_minute', value: 25 }],
            },
          ],
        }
      : { data: [], next_page: 'next' },
  )
  const value = await readAnthropicQuota(h.input)

  expect(h.calls).toHaveLength(2)
  expect(h.calls[0].headers.get('x-api-key')).toBe('synthetic-token')
  expect(value.windows[0]).toMatchObject({ kind: 'configured_limit', total: 25, modelID: 'selected-model' })
  expect(value.windows[0].used).toBeUndefined()
  expect(value.windows[0].remaining).toBeUndefined()
})

test('Fireworks rejects ambiguous accounts and excludes GPU quotas from chat model limits', async () => {
  const h = request('fireworks-ai', (url) =>
    url.pathname === '/v1/accounts'
      ? { accounts: [{ name: 'accounts/synthetic' }] }
      : {
          quotas: [
            { name: 'accounts/synthetic/quotas/h100', value: '4' },
            { name: 'accounts/synthetic/quotas/monthly-spend-usd', value: '200', usage: 20 },
          ],
        },
  )
  const value = await readFireworksQuota(h.input)

  expect(value?.windows).toHaveLength(1)
  expect(value?.windows[0]).toMatchObject({ unit: 'USD', total: 200, used: 20, remaining: 180 })
  const ambiguous = request('fireworks-ai', () => ({ accounts: [{ name: 'accounts/one' }, { name: 'accounts/two' }] }))

  expect((await readFireworksQuota(ambiguous.input))?.availability).toBe('unavailable')
  expect(ambiguous.calls).toHaveLength(1)
})

test('OpenRouter key budgets are USD, and account credits are requested only for management keys', async () => {
  let management = false
  const h = request('openrouter', (url) =>
    url.pathname.endsWith('/credits')
      ? { data: { total_credits: 100, total_usage: 20 } }
      : {
          data: {
            limit: 50,
            limit_remaining: 40,
            is_management_key: management,
            free_model_daily_requests: { limit: 50, remaining: 38, used: 12 },
          },
        },
  )
  const ordinary = await readOpenRouterQuota(h.input)

  expect(h.calls).toHaveLength(1)
  expect(ordinary?.balances?.[0]).toMatchObject({ scope: 'key', amount: '40', unit: 'USD' })
  expect(ordinary?.windows).toHaveLength(0)
  management = true
  h.input.apiModelID = 'native-model:free'
  const value = await readOpenRouterQuota(h.input)

  expect(value?.balances?.[1]).toMatchObject({ scope: 'account', amount: '80', unit: 'USD' })
  expect(value?.windows[0]).toMatchObject({ used: 12, remaining: 38, unit: 'requests' })
  expect(h.calls.at(-1)?.url.pathname).toBe('/api/v1/credits')
})
