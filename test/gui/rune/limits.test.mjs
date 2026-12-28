import { expect, test } from 'bun:test'

import { createRuneLimits } from '../../../src/app/gui-rune/limits'
import { createRuneLimitsSchedule } from '../../../src/app/gui-rune/limits-schedule'

function fixture() {
  const listeners = new Map()
  const signal = (key) => ({ Connect: (callback) => listeners.set(key, callback) })
  const requests = []
  const deferred = new Set()
  const timers = new Map()
  let onChange
  let visible = false
  let session = { id: 'same-session', serverId: 'remote', directory: '/synthetic' }
  let model = { providerId: 'synthetic', modelId: 'first' }
  const context = {
    CreateSignal: () => ({
      Fire() {
        onChange?.()
      },
    }),
    Disposing: signal('dispose'),
    services: {
      Composer: { Active: () => true, Directory: () => session.directory, Model: () => model },
      Layout: { PanelState: () => (visible ? 'visible' : 'closed') },
      Models: {
        Get: (providerId, modelId) => ({
          modelName: providerId === 'synthetic' && ['first', 'second'].includes(modelId) ? modelId : undefined,
        }),
        Changed: signal('catalog'),
      },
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
  const limits = createRuneLimits(
    context,
    () => session,
    () => false,
    (read) => {
      deferred.add(read)

      return { cancel: () => deferred.delete(read) }
    },
    createRuneLimitsSchedule((seconds, run) => {
      timers.set(run, seconds)

      return { cancel: () => timers.delete(run) }
    }),
    undefined,
    (run) => {
      deferred.add(run)

      return { cancel: () => deferred.delete(run) }
    },
  )

  return {
    panel: (minutes) => limits.panel(session, minutes),
    timers,
    changed() {
      const { promise, resolve } = Promise.withResolvers()

      onChange = resolve

      return promise
    },
    requests,
    setVisible(value) {
      visible = value
    },
    runDeferred() {
      const reads = [...deferred]

      deferred.clear()

      return Promise.all(reads.map((read) => read()))
    },
    switchServer() {
      session = { ...session, serverId: 'local' }
      listeners.get('route')()
    },
    switchModel(modelId = 'second') {
      model = { ...model, modelId }
    },
    connectionChanged(connected) {
      listeners.get('connection')(connected)
    },
    credentialChanged(serverId, directory) {
      listeners.get('credential.')({ serverId, directory })
    },
    catalogChanged(directory) {
      for (const key of ['integration.updated', 'provider.updated'])
        listeners.get(key)({ serverId: session.serverId, data: { eventLocation: { directory } } })
    },
  }
}

test('one visible credential switch survives foreign catalog updates during and after the read', async () => {
  const host = fixture()

  host.setVisible(true)
  host.credentialChanged('remote')
  host.catalogChanged('/synthetic')
  host.credentialChanged('remote')
  expect(host.panel().status).toBe('loading')
  await host.runDeferred()
  host.panel()
  const read = host.runDeferred()

  host.catalogChanged('/other')
  answer(host.requests[0])
  await read
  host.catalogChanged('/config/opencode')
  expect(host.panel().status).toBe('ready')
  await host.runDeferred()
  expect(host.requests).toHaveLength(1)
  host.catalogChanged('/synthetic')
  expect(host.panel().snapshot).toBeUndefined()
})

test('periodic Limits reads require opt-in, a ready visible target and a current timer', async () => {
  const host = fixture()

  host.setVisible(true)
  const first = host.panel().refresh()

  answer(host.requests[0])
  await first
  host.panel()
  host.panel(0)
  expect(host.timers.size).toBe(0)
  host.panel(5)
  const [expired] = host.timers.keys()

  host.panel(1)
  host.panel(1)
  expect([...host.timers.values()]).toEqual([60])
  expired()
  expect(host.requests).toHaveLength(1)
  const [tick] = host.timers.keys()

  host.timers.delete(tick)
  tick()
  const refreshing = host.changed()

  expect(host.requests).toHaveLength(2)
  expect(host.requests[1].input.force).toBe(false)
  answer(host.requests[1])
  await refreshing
  host.panel(1)
  const [late] = host.timers.keys()

  host.setVisible(false)
  host.panel(1)
  expect(host.timers.size).toBe(0)
  late()
  expect(host.requests).toHaveLength(2)
})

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

test('opening Limits reads the current target once without forcing a provider refresh', async () => {
  const host = fixture()

  host.panel()
  await host.runDeferred()
  expect(host.requests).toHaveLength(0)

  host.setVisible(true)
  host.switchModel('stale-on-other-server')
  expect(host.panel().status).toBe('no-model')
  await host.runDeferred()
  expect(host.requests).toHaveLength(0)

  host.switchModel('first')
  host.panel()
  host.panel()
  const initial = host.runDeferred()

  expect(host.requests).toHaveLength(1)
  expect(host.requests[0]).toMatchObject({
    input: { providerID: 'synthetic', modelID: 'first', force: false },
    options: { server: 'remote', directory: '/synthetic' },
  })
  answer(host.requests[0])
  await initial
  expect(host.panel().status).toBe('ready')
  host.connectionChanged(true)
  expect(host.panel().status).toBe('ready')
  await host.runDeferred()
  expect(host.requests).toHaveLength(1)

  host.switchModel()
  host.panel()
  host.switchServer()
  host.panel()
  const switched = host.runDeferred()

  expect(host.requests).toHaveLength(2)
  expect(host.requests[1]).toMatchObject({ input: { modelID: 'second' }, options: { server: 'local' } })
  answer(host.requests[1])
  await switched
})
