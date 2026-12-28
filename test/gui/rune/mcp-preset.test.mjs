import { expect, mock, test } from 'bun:test'

import { createRuneMcpRestore } from '../../../src/app/gui-rune/mcp-preferences'
import { runRuneMcpPreset } from '../../../src/app/gui-rune/mcp-preset'

test('a ready empty Rune catalog does not consume startup MCP restoration', async () => {
  const session = { id: 'one', directory: '/synthetic', serverId: 'local' }
  const signal = { Connect: mock() }
  const deferred = []
  const restore = createRuneMcpRestore(
    { services: { Server: { Connected: signal }, Sessions: { RoutedChanged: signal } }, Disposing: signal },
    () => session,
    (run) => {
      deferred.push(run)
    },
  )
  const saved = { restoreMcp: { shared: 'enabled' } }
  const panel = { writable: true, rows: [], pending: () => false, applyPreset: mock(async () => []) }

  restore(session, panel, saved)
  expect(deferred).toHaveLength(0)
  panel.rows = [{ name: 'shared', status: 'disabled' }]
  restore(session, panel, saved)
  restore(session, panel, saved)
  expect(deferred).toHaveLength(1)
  await deferred[0]()
  expect(panel.applyPreset).toHaveBeenCalledWith(saved.restoreMcp, [{ name: 'shared', action: 'connect' }])
})

test('preset application trusts readback and retries just the remaining changes', async () => {
  const rows = new Map([
    ['healthy', 'disabled'],
    ['failing', 'disabled'],
    ['disappearing', 'disabled'],
  ])
  const calls = []
  const state = {
    states: { healthy: 'enabled', failing: 'enabled', disappearing: 'enabled' },
    reviewed: ['disappearing', 'failing', 'healthy'].map((name) => ({ name, action: 'connect' })),
    current: () => true,
    wait: async () => {},
    read: async () => [...rows].map(([name, status]) => ({ name, status })),
    async mutate({ name }) {
      calls.push(name)

      if (name === 'disappearing') rows.delete(name)
      else if (name === 'healthy') rows.set(name, 'connected')
    },
  }

  expect(await runRuneMcpPreset(state)).toEqual(['disappearing', 'failing'])
  expect(calls).toEqual(['disappearing', 'failing', 'healthy'])

  await expect(
    runRuneMcpPreset({
      ...state,
      reviewed: [{ name: 'failing', action: 'connect' }],
      async mutate({ name }) {
        calls.push(name)
        rows.set(name, 'connected')
      },
    }),
  ).resolves.toEqual([])
  expect(calls.slice(3)).toEqual(['failing'])
})

test('preset application does not persist or mutate when live connections no longer match the preview', async () => {
  const calls = []

  await expect(
    runRuneMcpPreset({
      states: { shared: 'enabled' },
      reviewed: [{ name: 'shared', action: 'connect' }],
      current: () => true,
      wait: async () => {},
      read: async () => [{ name: 'shared', status: 'connected' }],
      persist: async () => {
        calls.push('persist')
      },
      mutate: async () => {
        calls.push('mutate')
      },
    }),
  ).rejects.toThrow('MCP connections changed')
  expect(calls).toEqual([])
})
