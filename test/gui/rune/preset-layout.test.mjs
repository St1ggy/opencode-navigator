import { expect, mock, test } from 'bun:test'

import { createRunePresetLayout } from '../../../src/app/gui-rune/preset-layout'

test('workspace overlays stay separate across same-directory servers and do not replace saved layout', () => {
  const local = { id: 'local-session', directory: '/synthetic', serverId: 'local' }
  const remote = { id: 'remote-session', directory: local.directory, serverId: 'remote' }
  let routed = local
  let routeChanged
  const layout = createRunePresetLayout(
    {
      CreateSignal: () => ({ Fire: mock() }),
      Disposing: { Connect: mock() },
      services: {
        Server: { Connected: { Connect: mock() } },
        Sessions: {
          RoutedChanged: {
            Connect: (callback) => {
              routeChanged = callback
            },
          },
        },
      },
    },
    () => routed,
    {},
  )
  const preferences = {
    global: { layout: { sections: {}, expanded: { todo: false } } },
    worktree: { layout: { sections: { skills: false }, expanded: {} } },
    mcp: {},
  }

  layout.setDefaults(local, preferences)
  layout.apply(local, { sections: { skills: true }, expanded: { mcp: true } })
  expect(layout.current().sections.skills).toBe(true)
  expect(layout.current().expanded.mcp).toBe(true)
  expect(layout.current(false).expanded.mcp).toBe(false)

  layout.apply(local, { sections: { limits: false }, expanded: {} }, false)
  routed = remote
  routeChanged()
  layout.apply(local, { sections: { limits: true }, expanded: { mcp: true } })
  expect(layout.current().sections.limits).toBe(false)
  expect(layout.current().expanded.mcp).toBe(false)

  routed = local
  routeChanged()
  layout.setDefaults(local, preferences)
  expect(layout.current().expanded.mcp).toBe(true)
  layout.reload(local, preferences, 'worktree')
  expect(layout.current().sections.limits).toBe(false)
  expect(layout.current().sections.skills).toBe(false)
  expect(layout.current().expanded.mcp).toBe(false)
})
