import { expect, mock, test } from 'bun:test'

import { createRuneListOrder } from '../../../src/app/gui-rune/list-order'
import { sectionListSettings } from '../../../src/app/gui-rune/list-settings'
import { quickActionDraftChange, resolveQuickActionDraft } from '../../../src/features/sidebar-settings/rune'

test('section edits preserve inherited order and unrelated expansion without copying Global defaults', () => {
  const global = { layout: { sections: { skills: false }, order: ['todo', 'limits'] } }
  const worktree = { layout: { sections: { mcp: false }, expanded: { limits: false } } }
  const base = sectionListSettings.resolve({ global, worktree }, 'worktree')
  const next = sectionListSettings.resolve({ global, worktree }, 'worktree')

  expect(base.visibility.skills).toBe(false)
  expect(base.visibility.mcp).toBe(false)
  expect(sectionListSettings.difference(base, next)).toBeUndefined()
  next.visibility.todo = false
  const delta = sectionListSettings.difference(base, next)

  expect(sectionListSettings.change('local', 'revision', delta, worktree)).toEqual({
    kind: 'sections',
    scope: 'local',
    expectedScope: 'revision',
    layout: { sections: { mcp: false, todo: false }, expanded: { limits: false }, order: undefined },
  })
})

test('section limits and expansion only override edited fields, including unlimited rows', () => {
  const global = { itemLimits: { todo: 3, skills: 2 }, layout: { expanded: { todo: false } } }
  const worktree = { itemLimits: { skills: 4 } }
  const base = sectionListSettings.resolve({ global, worktree }, 'worktree')
  const next = sectionListSettings.resolve({ global, worktree }, 'worktree')

  expect(next.limits).toMatchObject({ todo: 3, skills: 4, code_mode: 5 })
  expect(next.limits.lsp).toBeUndefined()
  expect(next.limits.limits).toBeUndefined()
  next.limits.todo = 0
  const change = () =>
    sectionListSettings.change('local', 'revision', sectionListSettings.difference(base, next), worktree)

  expect(change().layout).toBeUndefined()
  expect(change().itemLimits).toEqual({ todo: 0 })
  next.expanded.todo = true
  expect(change().layout.expanded).toEqual({ todo: true })
  expect(global.layout.expanded.todo).toBe(false)
})

test('a visibility change leaves inherited ordering and other actions untouched', () => {
  const global = { order: ['session.new'], visibility: { 'session.export': false } }
  const local = { visibility: { 'session.new': true } }
  const base = resolveQuickActionDraft(global, local)
  const draft = resolveQuickActionDraft(global, local)

  expect(base.order[0]).toBe('session.new')
  expect(base.visibility['session.export']).toBe(false)
  expect(quickActionDraftChange(base, draft)).toBeUndefined()
  draft.visibility['session.new'] = false
  expect(quickActionDraftChange(base, draft)).toEqual({ order: undefined, visibility: { 'session.new': false } })
})

test('keyboard and pointer ordering share one draft; Escape leaves the draft unchanged', () => {
  let order = ['session.rename', 'session.timeline', 'session.copy']
  const focus = mock()
  const sort = createRuneListOrder({
    label: (id) => id,
    order: () => order,
    update: (next) => {
      order = next
    },
    notify: mock(),
    focus,
  })

  sort.drop('session.rename', 'session.timeline', 'after')
  expect(order).toEqual(['session.timeline', 'session.rename', 'session.copy'])
  sort.pick('session.rename')
  sort.move('session.rename', 'End')
  expect(sort.announcement()).toContain('position 3')
  sort.move('session.rename', 'Escape')
  expect(order).toEqual(['session.timeline', 'session.rename', 'session.copy'])
  sort.pick('session.rename')
  sort.move('session.rename', 'ArrowDown')
  sort.pick('session.rename')
  expect(order).toEqual(['session.timeline', 'session.copy', 'session.rename'])
  expect(focus).toHaveBeenLastCalledWith('session.rename')
})
