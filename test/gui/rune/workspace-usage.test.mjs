import { expect, mock, test } from 'bun:test'

import { readRuneLimits } from '../../../src/app/gui-rune/limits-rpc'
import { createGuiNativeQuotaAdapter } from '../../../src/app/gui/adapters/native-quota'
import { hostUsage } from '../../fixtures/host-usage'

const session = { id: 'session', directory: '/synthetic project', serverId: 'remote' }
const location = { directory: session.directory }
const model = { providerID: 'console', modelID: 'model', sessionID: session.id }
const response = { data: hostUsage, location }

function rune(providerId = 'opencode-go') {
  const entry = { providerId, modelId: 'model', integration: 'opencode', paid: true, free: false }
  const server = {
    EncodeUri: encodeURIComponent,
    RequestAsync: mock(async () => ({ ok: true, json: response })),
    RpcAsync: mock(),
  }
  const read = () =>
    readRuneLimits(server, { session, model: { ...model, providerID: providerId } }, false, { List: () => [entry] })

  return { entry, server, read }
}

test('Rune reads Go meters from the selected server and never falls back to quota RPC', async () => {
  const { read, server, entry } = rune()
  const result = await read()

  expect(result.snapshot.windows.map((row) => row.remaining)).toEqual([80, 0, 100])
  expect(server.RequestAsync).toHaveBeenCalledWith(
    'GET',
    '/api/experimental/usage/limits?location%5Bdirectory%5D=%2Fsynthetic%20project',
    undefined,
    { server: 'remote' },
  )
  for (const [status, availability] of [
    [401, 'unauthenticated'],
    [403, 'permission_required'],
    [429, 'rate_limited'],
    [503, 'unavailable'],
  ]) {
    server.RequestAsync.mockResolvedValueOnce({ ok: false, status })
    const failed = await read()

    expect(failed.snapshot.availability).toBe(availability)
  }
  server.RequestAsync.mockResolvedValueOnce({ ok: true, json: { ...response, location: { directory: '/other' } } })
  expect(await read()).toEqual({ status: 'error' })
  const pending = read()

  entry.integration = 'other'
  expect(await pending).toEqual({ status: 'error' })
  expect(server.RpcAsync).not.toHaveBeenCalled()
})

test('Rune excludes free models from Console budgets and handles signed-out workspaces', async () => {
  const { read, entry, server } = rune('console')
  const result = await read()

  expect(result.snapshot.windows.map((row) => row.remaining)).toEqual([70, 15])
  entry.free = true
  const free = await read()

  expect(free.snapshot.windows).toEqual([])
  server.RequestAsync.mockResolvedValueOnce({ ok: true, json: { location, data: null } })
  const signedOut = await read()

  expect(signedOut.snapshot.availability).toBe('unauthenticated')
})

test('Electron uses its session client for Console and rejects stale replies', async () => {
  const limits = mock(async () => response)
  const rpc = mock()
  let live = true
  const request = {
    client: { experimental: { usage: { limits } }, rpc },
    location,
    current: () => live,
    data: { location: { provider: { list: () => [{ id: 'console', name: 'Console', integrationID: 'opencode' }] } } },
  }
  const adapter = createGuiNativeQuotaAdapter({ read: () => request }, {})
  const { signal } = new AbortController()
  const result = await adapter.read(model, signal)

  expect(result.workspaceId).toBe(hostUsage.workspace.id)
  expect(limits).toHaveBeenCalledWith({ location }, { signal })
  limits.mockRejectedValueOnce({ _tag: 'ForbiddenError' })
  const failure = await adapter.read(model, signal)

  expect(failure.availability).toBe('permission_required')
  const pending = adapter.read(model, signal)

  live = false
  await expect(pending).rejects.toThrow('Workspace changed')
  expect(rpc).not.toHaveBeenCalled()
})
