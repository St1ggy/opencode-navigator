import { expect, mock, test } from 'bun:test'

import { createRuneMcpGroups } from '../../../src/app/gui-rune/mcp-groups'

test('a group retry keeps the original direction and excludes successful servers', async () => {
  const signal = { Connect: mock(), Fire: mock() }
  const context = {
    CreateSignal: () => signal,
    Disposing: signal,
    services: { Server: { Connected: signal }, Sessions: { RoutedChanged: signal } },
  }
  const session = { id: 'root', serverId: 'local', directory: '/test' }
  let routed = session
  const groups = createRuneMcpGroups(context, () => routed)
  const calls = []
  const panel = {
    writable: true,
    mutating: false,
    pending: () => false,
    async applyGroup(states, reviewed) {
      calls.push({ states, reviewed })

      return calls.length === 1 ? ['second'] : []
    },
  }
  const members = [
    { name: 'first', status: 'connected' },
    { name: 'second', status: 'connected' },
  ]

  await groups(session, panel)('Favorites', members).toggle()
  expect(calls[0]).toEqual({
    states: { first: 'disabled', second: 'disabled' },
    reviewed: [
      { name: 'first', action: 'disconnect' },
      { name: 'second', action: 'disconnect' },
    ],
  })

  members[0].status = 'disabled'
  const partial = groups(session, panel)('Favorites', members)

  expect(partial.connect).toBe(true)
  expect(partial.failure?.message).toContain('second')
  await partial.failure.retry()
  expect(calls[1]).toEqual({
    states: { second: 'disabled' },
    reviewed: [{ name: 'second', action: 'disconnect' }],
  })

  routed = { ...session, serverId: 'remote' }
  await partial.toggle()
  expect(calls).toHaveLength(2)
})
