import { expect, test } from 'bun:test'

import { createRuneLimits } from '../../../src/app/gui-rune/limits'

function fixture() {
  const listeners = new Map()
  const signal = (key) => ({ Connect: (callback) => listeners.set(key, callback) })
  const requests = []
  let session = { id: 'same-session', serverId: 'remote', directory: '/synthetic' }
  let model = { providerId: 'synthetic', modelId: 'first' }
  const context = {
    CreateSignal: () => ({
      Fire() {
        // The assertions read the panel state directly.
      },
    }),
    Disposing: signal('dispose'),
    services: {
      Composer: { Active: () => true, Directory: () => session.directory, Model: () => model },
      Layout: { PanelState: () => 'closed' },
      Servers: { List: () => [{ key: session.serverId, state: 'ready' }] },
      Sessions: { RoutedChanged: signal('route') },
      Server: {
        Connected: signal('connection'),
        OnEvent: signal,
        RpcAsync(id, method, input, options) {
          const { promise, resolve } = Promise.withResolvers()

          requests.push({ id, method, input, options, resolve })

          return promise
        },
      },
    },
  }
  const limits = createRuneLimits(context, () => session)

  return {
    panel: () => limits.panel(session),
    requests,
    switchServer() {
      session = { ...session, serverId: 'local' }
      listeners.get('route')()
    },
    switchModel(modelId = 'second') {
      model = { ...model, modelId }
    },
    credentialChanged(serverId, directory) {
      listeners.get('credential.')({ serverId, directory })
    },
  }
}

function answer(request, overrides = {}) {
  const { providerID, modelID, sessionID, variant } = request.input
  const model = { providerID, modelID, sessionID, variant }

  request.resolve({
    ok: true,
    json: {
      output: {
        model,
        providerId: model.providerID,
        providerName: 'Synthetic account',
        fetchedAt: 1,
        availability: 'ready',
        windows: [],
        ...overrides,
      },
    },
  })
}

test('Rune reads only the selected server and suppresses duplicate or stale quota results', async () => {
  const host = fixture()
  const original = host.panel().refresh()

  await host.panel().refresh()
  expect(host.requests).toHaveLength(1)
  expect(host.requests[0]).toMatchObject({
    id: 'opencode-navigator.quotas',
    method: 'read',
    input: { providerID: 'synthetic', modelID: 'first', sessionID: 'same-session', force: true },
    options: { server: 'remote', directory: '/synthetic' },
  })
  host.switchServer()
  answer(host.requests[0])
  await original
  expect(host.panel().snapshot).toBeUndefined()

  const local = host.panel().refresh()

  host.switchModel()
  answer(host.requests[1])
  await local
  expect(host.panel().status).toBe('idle')

  const current = host.panel().refresh()

  host.credentialChanged('remote', '/synthetic')
  host.credentialChanged('local', '/foreign')
  answer(host.requests[2])
  await current
  expect(host.panel().status).toBe('ready')
  host.credentialChanged('local', '/synthetic')
  expect(host.panel().snapshot).toBeUndefined()
})

test('Rune refuses a quota snapshot for a different provider', async () => {
  const host = fixture()
  const reading = host.panel().refresh()

  answer(host.requests[0], { providerId: 'different-provider' })
  await reading
  expect(host.panel()).toMatchObject({ status: 'error', snapshot: undefined })
})

test('a quota request is stale after the panel observes another composer model', async () => {
  const host = fixture()
  const reading = host.panel().refresh()

  host.switchModel()
  expect(host.panel().status).toBe('idle')
  host.switchModel('first')
  answer(host.requests[0])
  await reading
  expect(host.panel()).toMatchObject({ status: 'idle', snapshot: undefined })
})
