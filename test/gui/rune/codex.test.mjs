import { expect, mock, test } from 'bun:test'

import { createRuneCodex } from '../../../src/app/gui-rune/codex'
import { runeCodexRequest } from '../../../src/app/rune-preferences-helper/codex'

const model = { providerID: 'openai', modelID: 'selected', sessionID: 'session' }
const target = { model, session: { id: 'session', serverId: 'local', directory: '/synthetic' } }
const connectionID = 'credential:synthetic'
const accountID = 'synthetic-account'
const request = { operation: 'codex', target: { ...model, connectionID }, action: 'read' }

function fixture(hostAccount, reset) {
  const methods = []
  const client = {
    dispose: mock(),
    async request(method, params) {
      methods.push(method)

      if (method === 'account/read') return { account: { type: 'chatgpt' } }

      if (reset && method === 'account/rateLimitResetCredit/consume') return reset.submit(params)

      if (method !== 'account/rateLimits/read') throw new Error('Unexpected Codex operation')

      return {
        accountId: accountID,
        ordinaryUsageAllowed: reset?.allowed,
        rateLimits: {
          limitId: 'codex',
          normalModelSlug: null,
          primary: { usedPercent: 35, windowDurationMins: 300, resetsAt: 12_345 },
          secondary: null,
          credits: { balance: '12.345', unlimited: false, hasCredits: true },
        },
        rateLimitResetCredits: { availableCount: reset?.allowed ? 0 : 2, credits: null },
      }
    },
  }
  const store = { load: async () => ({ user: {} }), update: mock() }
  const helper = { codex: mock((input, verify) => runeCodexRequest(input, store, client, verify)) }
  const native = {
    status: 'ready',
    snapshot: {
      model: {
        ...model,
        hostConnection: {
          status: 'ready',
          id: connectionID,
          method: 'oauth',
          providerID: 'openai',
          accountID: hostAccount,
        },
      },
      connectionID,
      providerId: 'openai',
      providerName: 'OpenAI',
      fetchedAt: 123,
      windows: [],
      availability: 'unsupported',
    },
  }
  const services = {
    Servers: { Endpoint: () => ({ sameMachine: true, url: 'https://synthetic.invalid' }) },
    Server: { RpcAsync: mock(async () => ({ ok: true, json: { output: native.snapshot } })) },
    Dialog: { AnyOpen: () => false, ConfirmAsync: mock(async () => true) },
    Toast: { Show: mock() },
  }
  const read = createRuneCodex({ services }, helper)

  return { methods, helper, services, store, native, read, client }
}

test('Rune verifies again after confirmation and reconciles a lost reply using the persisted key even at zero credits', async () => {
  const reset = {
    allowed: false,
    submit: mock(async () => {
      if (reset.allowed) return { outcome: 'alreadyRedeemed' }

      reset.allowed = true
      throw new Error('lost reply')
    }),
  }
  const { store, services, native, read } = fixture(accountID, reset)
  let pending

  store.load = async () => ({ user: { pendingResetAttempt: pending } })
  store.update = async ({ user }) => {
    if (user.clearPendingResetAttempt) expect(user.clearPendingResetAttempt).toBe(pending.idempotencyKey)

    pending = user.pendingResetAttempt
  }
  services.Dialog.SelectAsync = mock(async () => (pending ? 'retry' : 'any'))
  const refresh = mock()
  const open = () => read(target, native, () => true, refresh)
  const first = await open()

  services.Dialog.ConfirmAsync.mockResolvedValueOnce(false)
  await first.reset('test')
  expect(reset.submit).not.toHaveBeenCalled()
  expect(pending).toBeUndefined()
  await first.reset('test')
  expect(reset.submit).toHaveBeenCalledTimes(1)
  const key = pending.idempotencyKey
  const next = await open()

  expect(next.pendingReset).toBe(true)
  expect(next.snapshot.bankedResets.availableCount).toBe(0)
  await next.reset('test')
  expect(reset.submit.mock.calls).toEqual([[{ idempotencyKey: key }], [{ idempotencyKey: key }]])
  expect(pending).toBeUndefined()
  expect(refresh).toHaveBeenCalledTimes(2)
  expect(JSON.stringify(services.Server.RpcAsync.mock.calls)).not.toContain(key)
})

test('Rune never records or submits a reset if final host verification fails or eligibility changes', async () => {
  const reset = { allowed: false, submit: mock() }
  const { store, client } = fixture(accountID, reset)
  const input = { ...request, target: { ...request.target, hostAccount: accountID }, action: 'consume', accountID }
  const verify = mock(async () => false)

  await expect(runeCodexRequest(input, store, client, verify)).rejects.toThrow('Connection changed')
  expect(verify).toHaveBeenCalledTimes(1)
  reset.allowed = true
  await expect(runeCodexRequest(input, store, client, verify)).rejects.toThrow('eligible')
  expect(verify).toHaveBeenCalledTimes(1)
  expect(store.update).not.toHaveBeenCalled()
  expect(reset.submit).not.toHaveBeenCalled()
})

test('only the app sidecar can read matching Codex account windows, balances and reset counts', async () => {
  const { read, native, methods, helper, services } = fixture(accountID)
  const remote = { ...target, session: { ...target.session, serverId: 'other' } }

  expect(await read(remote, native, () => true, mock())).toBe(native)
  expect(helper.codex).not.toHaveBeenCalled()
  const result = await read(target, native, () => true, mock())

  expect(result.snapshot.windows[0]).toMatchObject({ scope: 'account', used: 35 })
  expect(result.snapshot.balances[0].amount).toBe('12.345')
  expect(result.snapshot.bankedResets.availableCount).toBe(2)
  expect(result.link).toBeUndefined()
  expect(methods).toEqual(['account/read', 'account/rateLimits/read'])
  expect(JSON.stringify(services.Server.RpcAsync.mock.calls)).not.toContain(accountID)
})

test('Rune drops a changed connection and refuses a different local Codex account', async () => {
  const { read, native, services } = fixture('other')
  const mismatch = await read(target, native, () => true, mock())

  expect(mismatch.snapshot.windows).toEqual([])
  expect(mismatch.link).toBeUndefined()
  services.Server.RpcAsync.mockImplementation(async () => ({ ok: false }))
  expect(await read(target, native, () => true, mock())).toEqual({ status: 'error' })
})

test('unbound Codex uses explicit review and refuses a stale confirmation', async () => {
  const { read, native, services, methods, store } = fixture()
  let live = true
  const refresh = mock()
  const result = await read(target, native, () => live, refresh)

  expect(methods).toHaveLength(0)
  services.Dialog.ConfirmAsync.mockImplementationOnce(async () => false)
  await result.link()
  expect(store.update).not.toHaveBeenCalled()
  await result.link()
  expect(store.update).toHaveBeenCalledWith({
    expectedCodexAccount: null,
    user: { codexAccountBinding: { providerID: 'openai', connectionID, accountID } },
  })
  expect(refresh).toHaveBeenCalledTimes(1)
  services.Dialog.ConfirmAsync.mockImplementationOnce(async () => {
    live = false

    return true
  })
  await result.link()
  expect(store.update).toHaveBeenCalledTimes(1)
})

test('Rune reads the existing Electron connection binding without a second prompt', async () => {
  const { client, store } = fixture()
  const key = JSON.stringify(['openai', { connectionID }])

  store.load = async () => ({ user: { codexAccountBindings: { [key]: accountID } } })
  const { snapshot } = await runeCodexRequest(request, store, client)

  expect(snapshot.accountId).toBe(accountID)
  expect(snapshot.model.accountSource).toBe('binding')
  expect(store.update).not.toHaveBeenCalled()
})
