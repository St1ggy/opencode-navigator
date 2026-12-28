import { expect, test } from 'bun:test'

import { createNativeQuotaService } from '../src/features/provider-limits/server/quota-service'

import type { Context } from '@opencode/plugin/promise/plugin'
import type { SessionHttpRequest, SessionHttpResponse } from '@opencode/plugin/promise/session'

function harness(providerID = 'deepseek', method: 'external' | 'key' | 'oauth' = 'key', methodID = 'chatgpt-browser') {
  let connection = { type: 'credential' as const, id: 'one', label: 'Synthetic', method }
  let token = 'synthetic-secret'
  let billTo: string | undefined
  let billingStatus = 200
  let onRequest: (() => void) | undefined
  const requests: { url: string; method: string; auth: string | null }[] = []
  const host = {
    location: { directory: '/synthetic' },
    session: { get: async () => ({ id: 'session', location: { directory: '/synthetic' } }) },
    provider: {
      get: async () => ({ data: { id: providerID, name: providerID, integrationID: providerID, activation: 'auto' } }),
    },
    model: {
      list: async () => ({
        data: [
          {
            id: 'selected-model',
            modelID: 'native-model',
            providerID,
            enabled: true,
            headers: billTo === undefined ? {} : { 'X-HF-Bill-To': billTo },
          },
        ],
      }),
    },
    integration: {
      connection: {
        active: async () => connection,
        async resolve() {
          if (method === 'external') return { type: method, methodID: 'synthetic-external' }

          if (method === 'oauth') return { type: method, methodID, access: token }

          return { type: method, key: token }
        },
      },
    },
  } as unknown as Context
  const fetcher = Object.assign(
    async (url: string | URL | Request, options?: RequestInit) => {
      requests.push({
        url: String(url),
        method: options?.method ?? 'GET',
        auth: new Headers(options?.headers).get('authorization'),
      })

      onRequest?.()

      if (providerID === 'huggingface') return Response.json({ balanceUsd: 12.5 }, { status: billingStatus })

      if (providerID === 'venice') return Response.json({ data: { balances: { USD: 3 } } }, { status: billingStatus })

      if (providerID.startsWith('kimi-code-plan-'))
        return Response.json({ usage: { limit: 50, used: 40 } }, { status: billingStatus })

      if (providerID === 'zai-coding-plan')
        return Response.json(
          { success: true, code: 200, data: { limits: [{ type: 'TOKENS_LIMIT', percentage: 80 }] } },
          { status: billingStatus },
        )

      return Response.json({
        is_available: true,
        balance_infos: [
          { currency: 'USD', total_balance: '42.00', granted_balance: '2.00', topped_up_balance: '40.00' },
        ],
      })
    },
    { preconnect() {} },
  ) as typeof fetch
  const service = createNativeQuotaService(host, new AbortController().signal, fetcher)

  return {
    service,
    requests,
    host,
    billing(target?: string, status = 200, change?: () => void) {
      billTo = target
      billingStatus = status
      onRequest = change
    },
    switchAccount() {
      connection = { ...connection, id: 'two' }
      token = 'second-synthetic-secret'
      service.invalidate()
    },
    rotateToken() {
      token = 'rotated-synthetic-secret'
    },
  }
}

test.each([
  ['kimi-code-plan-global', 'https://api.kimi.ai/coding/v1/usages'],
  ['kimi-code-plan-cn', 'https://api.kimi.com/coding/v1/usages'],
  ['zai-coding-plan', 'https://api.z.ai/api/monitor/usage/quota/limit'],
])('%s keeps the selected region and rejects rotated credentials and denied access', async (providerID, url) => {
  const h = harness(providerID, providerID.startsWith('kimi') ? 'oauth' : 'key')
  const read = () =>
    h.service.read(
      { providerID, modelID: 'selected-model', sessionID: 'session', force: true },
      new AbortController().signal,
    )

  try {
    expect((await read()).windows).toMatchObject([{ remaining: 20, scope: 'connection' }])
    h.billing(undefined, 200, h.rotateToken)
    expect(await read()).toMatchObject({ availability: 'unauthenticated', windows: [] })
    h.billing(undefined, 403)
    expect((await read()).availability).toBe('permission_required')
    expect(h.requests.map((request) => request.url)).toEqual([url, url, url])
  } finally {
    await h.service.dispose()
  }
})

test('Hub credits follow model billing headers, reject ambiguous targets and never fall back to personal credits', async () => {
  const h = harness('huggingface')
  const read = () =>
    h.service.read(
      { providerID: 'huggingface', modelID: 'selected-model', sessionID: 'session' },
      new AbortController().signal,
    )

  try {
    expect((await read()).balances?.[0]).toMatchObject({ amount: '12.5', unit: 'USD', label: 'Personal Hub credits' })
    h.billing('settings')
    expect((await read()).balances?.[0].label).toBe('Organization Hub credits')
    h.billing('synthetic-org', 403)
    expect((await read()).availability).toBe('permission_required')
    for (const invalid of ['', '../settings', '0123456789abcdef01234567']) {
      h.billing(invalid)
      expect((await read()).availability).toBe('unsupported')
    }
    expect(h.requests.map((r) => r.url)).toEqual([
      'https://huggingface.co/api/settings/billing/credits',
      'https://huggingface.co/api/organizations/settings/billing/credits',
      'https://huggingface.co/api/organizations/synthetic-org/billing/credits',
    ])
    h.billing('other-org', 200, () => h.billing('new-org'))
    expect((await read()).availability).toBe('unauthenticated')
  } finally {
    await h.service.dispose()
  }
})

test('native provider reads reuse only the active integration credential and return no secret material', async () => {
  const h = harness()
  const target = {
    providerID: 'deepseek',
    modelID: 'selected-model',
    sessionID: 'session',
    connectionID: 'credential:one',
  }

  try {
    const first = await h.service.read(target, new AbortController().signal)

    expect(first.availability).toBe('ready')
    expect(first.balances?.[0]).toMatchObject({ amount: '42.00', unit: 'USD' })
    expect(h.requests).toHaveLength(1)
    expect(h.requests[0].auth).toBe('Bearer synthetic-secret')
    expect(JSON.stringify(first)).not.toContain('synthetic-secret')
    await h.service.read(target, new AbortController().signal)
    expect(h.requests).toHaveLength(1)
    h.switchAccount()
    expect((await h.service.read(target, new AbortController().signal)).availability).toBe('unauthenticated')
    expect(h.requests).toHaveLength(1)
    await h.service.read({ ...target, connectionID: 'credential:two' }, new AbortController().signal)
    expect(h.requests[1].auth).toBe('Bearer second-synthetic-secret')
  } finally {
    await h.service.dispose()
  }
})

test('passive and manual quota refreshes only read balances, never generate model output', async () => {
  const h = harness()
  const target = { providerID: 'deepseek', modelID: 'selected-model', sessionID: 'session' }

  try {
    for (const force of [false, false, true, true]) {
      const snapshot = await h.service.read({ ...target, force }, new AbortController().signal)

      expect(snapshot.availability).toBe('ready')
    }

    expect(h.requests.map(({ url, method }) => ({ url, method }))).toEqual(
      Array.from({ length: 3 }, () => ({ url: 'https://api.deepseek.com/user/balance', method: 'GET' })),
    )
  } finally {
    await h.service.dispose()
  }
})

test('unresolved external credentials never trigger native quota requests', async () => {
  const h = harness('deepseek', 'external')

  try {
    const result = await h.service.read(
      { providerID: 'deepseek', modelID: 'selected-model', sessionID: 'session', connectionID: 'credential:one' },
      new AbortController().signal,
    )

    expect(result.availability).toBe('unauthenticated')
    expect(h.requests).toHaveLength(0)
  } finally {
    await h.service.dispose()
  }
})

test.each(['chatgpt-browser', 'chatgpt-headless', 'chatgpt-token-sharing'])(
  'the native server exposes %s to Rune separately from unobserved OpenAI API limits',
  async (methodID) => {
    const codex = harness('openai', 'oauth', methodID)
    const api = harness('openai')
    const target = { providerID: 'openai', modelID: 'selected-model', sessionID: 'session' }
    const { signal } = new AbortController()

    try {
      const snapshot = await codex.service.read(target, signal)

      expect(snapshot).toMatchObject({
        model: { hostConnection: { id: 'credential:one', method: 'oauth', providerID: 'openai', status: 'ready' } },
        availability: 'unsupported',
        message: 'Codex subscription limits are unavailable through the selected OpenCode server.',
        windows: [],
      })
      expect(JSON.stringify(snapshot)).not.toContain('synthetic-secret')
      const foreign = await codex.service.read({ ...target, sessionID: 'foreign' }, signal)

      expect(foreign.model.hostConnection).toBeUndefined()
      expect(await api.service.read(target, signal)).toMatchObject({
        availability: 'waiting',
        message: 'No OpenAI API rate limits have been reported for this connection yet.',
        windows: [],
      })
      expect(codex.requests).toHaveLength(0)
      expect(api.requests).toHaveLength(0)
    } finally {
      await codex.service.dispose()
      await api.service.dispose()
    }
  },
)

test('credential rotation under the same connection ID rejects late quota observations', async () => {
  const h = harness('groq')
  const request = new Request('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer synthetic-secret' },
  })
  const event = {
    model: { id: 'selected-model', providerID: 'groq' },
    sessionID: 'session',
    kind: 'primary',
    agent: 'synthetic',
    request,
  }

  try {
    await h.service.request(event as unknown as SessionHttpRequest)
    h.rotateToken()
    expect(
      await h.service.response({
        ...event,
        response: new Response('', { headers: { 'x-ratelimit-remaining-tokens': '80' } }),
      } as unknown as SessionHttpResponse),
    ).toBe(false)
    const result = await h.service.read(
      { providerID: 'groq', modelID: 'selected-model', sessionID: 'session', connectionID: 'credential:one' },
      new AbortController().signal,
    )

    expect(result.windows).toHaveLength(0)
    expect(result.availability).toBe('waiting')
    expect(h.requests).toHaveLength(0)
  } finally {
    await h.service.dispose()
  }
})

test('compatible gateway headers are not presented as a native provider quota', async () => {
  const h = harness('groq')
  const request = new Request('https://synthetic-gateway.example/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer synthetic-secret' },
  })
  const event = {
    model: { id: 'selected-model', providerID: 'groq' },
    sessionID: 'session',
    kind: 'primary',
    agent: 'synthetic',
    request,
  }

  try {
    await h.service.request(event as unknown as SessionHttpRequest)
    expect(
      await h.service.response({
        ...event,
        response: new Response('', { headers: { 'x-ratelimit-remaining-tokens': '80' } }),
      } as unknown as SessionHttpResponse),
    ).toBe(false)
  } finally {
    await h.service.dispose()
  }
})

test('Venice scopes observed counters to the active key and distinguishes denied reads', async () => {
  const h = harness('venice')
  const target = { providerID: 'venice', modelID: 'selected-model', sessionID: 'session', force: true }
  const read = () => h.service.read(target, new AbortController().signal)
  const request = new Request('https://api.venice.ai/api/v1/chat/completions', {
    headers: { authorization: 'Bearer synthetic-secret' },
  })
  const event = {
    model: { providerID: 'venice', id: target.modelID },
    sessionID: 'session',
    kind: 'primary',
    agent: 'synthetic',
    request,
  }
  const response = new Response(null, {
    headers: {
      'x-ratelimit-remaining-requests': '0',
      'x-ratelimit-limit-requests': '10',
      'x-ratelimit-remaining-tokens': '20',
      'x-ratelimit-limit-tokens': '50',
      'x-ratelimit-reset-tokens': '1800000000000',
    },
  })

  try {
    await h.service.request(event as unknown as SessionHttpRequest)
    expect(await h.service.response({ ...event, response } as unknown as SessionHttpResponse)).toBe(true)
    const snapshot = await read()

    expect(snapshot.balances).toMatchObject([{ amount: '3' }])
    expect(snapshot.windows).toMatchObject([
      { remaining: 0, unit: 'requests' },
      { remaining: 20, unit: 'tokens', durationMinutes: 1, resetsAt: 1_800_000_000 },
    ])
    expect(snapshot.windows[0].durationMinutes).toBeUndefined()
    h.billing(undefined, 403)
    expect((await read()).availability).toBe('permission_required')
    h.billing(undefined, 200, h.rotateToken)
    expect(await read()).toMatchObject({ availability: 'unauthenticated', windows: [] })
    expect((await read()).windows).toEqual([])
  } finally {
    await h.service.dispose()
  }
})

test('Mistral exposes explicit API counters only on authenticated native responses', async () => {
  const h = harness('mistral')
  const target = { providerID: 'mistral', modelID: 'selected-model', sessionID: 'session' }
  const read = () => h.service.read(target, new AbortController().signal)
  const observe = async (host: string, token: string, headers: Record<string, string>) => {
    const request = new Request(`https://${host}/v1/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    })
    const event = {
      model: { providerID: 'mistral', id: target.modelID },
      sessionID: 'session',
      kind: 'primary',
      agent: 'synthetic',
      request,
    }

    await h.service.request(event as unknown as SessionHttpRequest)

    return h.service.response({
      ...event,
      response: new Response(null, { status: 429, headers }),
    } as unknown as SessionHttpResponse)
  }
  const counters = {
    'x-ratelimit-limit-req-minute': '0',
    'x-ratelimit-remaining-req-minute': '0',
    'x-ratelimit-limit-tokens-minute': '100',
    'x-ratelimit-remaining-tokens-minute': '75',
    'x-ratelimit-remaining-tokens-month': '4000',
    'x-ratelimit-remaining-req-second': '2',
  }

  try {
    expect(await observe('api.mistral.ai.example.org', 'synthetic-secret', counters)).toBe(false)
    expect(await observe('api.mistral.ai', 'other', counters)).toBe(false)
    expect(
      await observe('api.mistral.ai', 'synthetic-secret', { 'x-ratelimit-remaining': '12', 'retry-after': '30' }),
    ).toBe(false)
    expect((await read()).availability).toBe('waiting')
    expect(await observe('api.mistral.ai', 'synthetic-secret', counters)).toBe(true)
    const result = await read()

    expect(result.windows).toHaveLength(4)
    expect(result.windows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ unit: 'requests', remaining: 0, total: 0, durationMinutes: 1 }),
        expect.objectContaining({ unit: 'tokens', remaining: 75, used: 25, durationMinutes: 1 }),
        expect.objectContaining({ unit: 'tokens', remaining: 4000 }),
        expect.objectContaining({ unit: 'requests', remaining: 2 }),
      ]),
    )
    expect(result.windows.find((row) => row.remaining === 4000)?.durationMinutes).toBeUndefined()
    expect(result.windows.every((row) => row.kind === 'rate_limit' && row.modelID === target.modelID)).toBe(true)
    h.switchAccount()
    expect((await read()).windows).toEqual([])
    expect(h.requests).toHaveLength(0)
  } finally {
    await h.service.dispose()
  }
})

test('native headers are observed without inference calls or consuming response bodies', async () => {
  const h = harness('groq')
  const request = new Request('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer synthetic-secret' },
  })
  const common = {
    model: { id: 'selected-model', providerID: 'groq' },
    sessionID: 'session',
    kind: 'primary',
    agent: 'synthetic',
    request,
  }

  try {
    await h.service.request(common as unknown as SessionHttpRequest)
    const response = new Response('synthetic model stream', {
      headers: { 'x-ratelimit-limit-tokens': '100', 'x-ratelimit-remaining-tokens': '80' },
    })

    expect(await h.service.response({ ...common, response } as unknown as SessionHttpResponse)).toBe(true)
    expect(await response.text()).toBe('synthetic model stream')
    const snapshot = await h.service.read(
      { providerID: 'groq', modelID: 'selected-model', sessionID: 'session', connectionID: 'credential:one' },
      new AbortController().signal,
    )

    expect(snapshot.windows[0]).toMatchObject({ unit: 'tokens', used: 20, modelID: 'selected-model' })
    expect(h.requests).toHaveLength(0)
    h.switchAccount()
    expect(
      await h.service.response({
        ...common,
        response: new Response('', {
          headers: { 'x-ratelimit-limit-tokens': '100', 'x-ratelimit-remaining-tokens': '100' },
        }),
      } as unknown as SessionHttpResponse),
    ).toBe(false)
  } finally {
    await h.service.dispose()
  }
})
