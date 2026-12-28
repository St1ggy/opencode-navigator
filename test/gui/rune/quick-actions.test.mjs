import { expect, test } from 'bun:test'

import { createRuneQuickActions } from '../../../src/app/gui-rune/quick-actions'

function fixture() {
  const session = { id: 'ses_fixture', directory: '/synthetic', serverId: 'remote' }
  const calls = []
  const toasts = []
  let routed = session
  let ready = true
  let writable = true
  let turns = [{ role: 'user', messageId: 'msg_fixture' }]
  let dispatch
  const context = {
    services: {
      Commands: {
        Run: (...args) => {
          calls.push(args)

          return dispatch?.() ?? true
        },
      },
      Layout: {
        OpenSettings: (page) => {
          calls.push(['settings', page])
        },
        OpenDraft: (target) => {
          calls.push(['draft', target])
        },
      },
      Server: { CanWrite: () => writable },
      Servers: { List: () => [{ key: session.serverId, state: ready ? 'ready' : 'error' }] },
      Timeline: { Turns: () => turns },
      Toast: {
        Show: (toast) => {
          toasts.push(toast)
        },
      },
    },
  }
  const actions = createRuneQuickActions(context, () => routed)

  return {
    calls,
    toasts,
    action: (id) => actions(session).find((action) => action.id === id),
    disconnect: () => (ready = false),
    clearTurns: () => (turns = []),
    makeReadOnly: () => (writable = false),
    setParent: () => (routed = { ...session, parentId: 'ses_parent' }),
    changeServer: () => (routed = { ...session, serverId: 'other' }),
    setDispatch: (callback) => (dispatch = callback),
  }
}

test('Rune Quick Actions dispatch only verified argument-free commands and open native permissions settings', () => {
  const host = fixture()

  for (const id of [
    'session.list',
    'session.fork',
    'session.compact',
    'session.message.previous',
    'session.message.next',
    'permission.mode',
    'session.new',
  ]) {
    const action = host.action(id)

    expect(action.disabled).toBeUndefined()
    action.run()
  }

  expect(host.calls).toEqual([
    ['sessions'],
    ['session.fork'],
    ['session.compact'],
    ['message.previous'],
    ['message.next'],
    ['settings', 'general'],
    ['draft', { directory: '/synthetic', serverKey: 'remote' }],
  ])
  expect(host.action('session.export').run).toBeUndefined()
  expect(host.action('session.export').disabled).toContain('OpenCode session menu')
})

test('Compact rechecks the selected server and write access independently after selection', () => {
  for (const change of ['changeServer', 'makeReadOnly', 'disconnect']) {
    const host = fixture()
    const compact = host.action('session.compact')

    expect(compact.disabled).toBeUndefined()
    host[change]()
    compact.run()
    expect(host.calls).toEqual([])
  }
})

test('Rune Quick Actions recheck route, server and transcript before dispatching', () => {
  const host = fixture()
  const fork = host.action('session.fork')
  const compact = host.action('session.compact')
  const next = host.action('session.message.next')
  const settings = host.action('permission.mode')

  host.setParent()
  expect(host.action('session.compact').disabled).toBe('Requires a root session')
  compact.run()
  host.makeReadOnly()
  expect(host.action('session.fork').disabled).toBe('The selected server is read-only')
  fork.run()
  host.changeServer()
  settings.run()
  host.disconnect()
  expect(host.action('session.message.next').disabled).toBe('The selected server is unavailable')
  next.run()
  expect(host.calls).toEqual([])
})

test('Rune fork and Compact require conversation messages at the moment of dispatch', () => {
  const host = fixture()
  const fork = host.action('session.fork')
  const compact = host.action('session.compact')

  host.clearTurns()
  expect(host.action('session.compact').disabled).toBe('Requires conversation messages')
  fork.run()
  compact.run()
  expect(host.calls).toEqual([])
})

test('Rune Quick Actions report unregistered or denied native commands without a fallback dispatch', () => {
  const host = fixture()
  const action = host.action('session.list')

  host.setDispatch(() => false)
  action.run()
  host.setDispatch(() => {
    throw new Error('The host denies native command dispatch')
  })
  action.run()

  expect(host.calls).toEqual([['sessions'], ['sessions']])
  expect(host.toasts).toEqual(
    Array.from({ length: 2 }, () => ({ title: 'This action is unavailable in OpenCode', variant: 'error' })),
  )
})
