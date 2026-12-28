import { expect, test } from 'bun:test'

import { createRuneCodeMode } from '../../../src/app/gui-rune/code-mode'
import { executeActivity } from '../../../src/features/code-mode/activity'

function noop() {
  // The fixture reads the panel directly without mounting a window.
}

test('Execute activity counts runs, includes streaming and keeps failures in Recent', () => {
  const runs = ['streaming', 'running', 'error', 'completed'].map((status) => ({ status }))

  expect(executeActivity([]).tab).toBe('active')
  expect(executeActivity(runs)).toMatchObject({
    counts: { active: 2, recent: 2 },
    tab: 'active',
    visible: runs.slice(0, 2),
  })
  expect(executeActivity(runs, 'recent').visible).toEqual(runs.slice(2))
  expect(executeActivity(runs.slice(2)).tab).toBe('recent')
  expect(executeActivity(runs, 'active', false, 1)).toMatchObject({ visible: runs.slice(0, 1), extra: 1 })
  expect(executeActivity(runs, 'active', false, 0)).toMatchObject({ visible: runs.slice(0, 2), extra: 0 })
})

test('Rune preserves Execute selection and expansion through refresh, resets on server change and respects revert', () => {
  const session = { id: 'same', directory: '/synthetic', serverId: 'local' }
  let current = session
  let route
  const info = { id: session.id }
  const context = {
    AddDialog: noop,
    CreateSignal: () => ({ Fire: noop }),
    Disposing: { Connect: noop },
    services: {
      Dialog: { IsOpen: () => false },
      Server: { Connected: { Connect: noop } },
      Sessions: {
        RoutedChanged: {
          Connect(callback) {
            route = callback
          },
        },
      },
    },
  }
  const data = Array.from({ length: 7 }, (_, index) => ({
    type: 'assistant',
    id: `m${index}`,
    content: [
      {
        type: 'tool',
        name: 'execute',
        id: 'part',
        time: { created: 7 - index },
        state: { status: 'completed' },
      },
    ],
  }))
  const messages = {
    refresh: noop,
    snapshot: () => ({
      path: 'session',
      read: (path) => ({
        status: 'ready',
        json: { data: path === 'session' ? info : data },
      }),
    }),
  }
  const panel = createRuneCodeMode(context, {}, () => current, messages)
  const first = panel(current)

  expect(first.activity.visible).toHaveLength(5)
  expect(first.activity.extra).toBe(2)
  first.toggleAll()
  first.refresh()
  expect(panel(current).activity.visible).toHaveLength(7)
  first.select('active')
  expect(panel(current).activity.visible).toEqual([])
  first.select('recent')
  info.revert = { messageID: 'm4' }
  expect(panel(current).activity.visible.map(({ messageID }) => messageID)).toEqual(['m5', 'm6'])
  current = { ...session, serverId: 'remote' }
  route()
  first.select('active')
  first.toggleAll()
  expect(panel(current).activity).toMatchObject({ tab: 'recent', expanded: false })
})
