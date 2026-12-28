import { expect, test } from 'bun:test'

import { createRuneBehaviorSettings } from '../../../src/app/gui-rune/behavior-settings'

test('Rune stores scoped behavior independently of session opt-in and drops stale dialogs', async () => {
  const session = { id: 'one', directory: '/synthetic', serverId: 'local' }
  const snapshot = {
    global: { revision: 'g', limitsRefreshMinutes: 10 },
    worktree: { revision: 'w', limitsRefreshMinutes: 2 },
    catalog: {},
  }
  const saved = []
  const messages = []
  let generation = 1
  const choices = ['worktree', 'global', 'no', 'global']
  const prompts = ['0', '7', 'stale']
  const context = {
    CreateSignal: () => ({ Fire: () => {} }),
    services: {
      Server: { RpcAsync: async () => ({ ok: false }) },
      Toast: {
        Show: ({ title }) => {
          messages.push(title)
        },
      },
      Dialog: {
        AnyOpen: () => false,
        SelectAsync: async () => choices.shift(),
        PromptAsync: async () => {
          const value = prompts.shift()

          if (value === 'stale') generation++

          return value === 'stale' ? '6' : value
        },
      },
    },
  }
  const settings = createRuneBehaviorSettings(
    context,
    () => session,
    { read: async () => snapshot },
    {
      revision: () => generation,
      async save(_, change) {
        if (change.kind === 'toolbar-overflow') return false

        saved.push(change)

        return true
      },
    },
    { snapshot: () => snapshot },
  )
  const view = settings.settings(session)

  expect(settings.interval()).toBeUndefined()
  view.toggle(true)
  expect(settings.interval()).toBe(2)
  const first = view.edit('limits')

  expect(settings.settings(session).busy).toBe(true)
  await view.edit('mcp')
  await first
  expect(settings.settings(session).busy).toBe(false)
  expect(saved).toHaveLength(0)
  choices.unshift('worktree')
  await view.edit('limits')
  await view.edit('mcp')
  await view.edit('limits')
  expect(saved).toEqual([
    { kind: 'limits-refresh', scope: '/synthetic', expectedScope: 'w', value: 7 },
    { kind: 'remember-mcp', scope: 'global', expectedScope: 'g', value: false },
  ])
  expect(settings.interval()).toBeUndefined()
  choices.push('worktree', 'yes')
  await view.edit('mcp')
  expect(choices).toEqual(['worktree', 'yes'])
  expect(saved).toHaveLength(2)
  choices[1] = 'wrap'
  messages.length = 0
  await settings.settings(session).edit('toolbar')
  expect(choices).toEqual([])
  expect(messages).toEqual([])
  expect(settings.settings(session).busy).toBe(false)
})
