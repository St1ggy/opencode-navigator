import { expect, test } from 'bun:test'

import { runeToolbar } from '../../../src/app/gui-rune/toolbar'
import { createToolbarDraft } from '../../../src/app/gui-rune/toolbar-draft'

const ui = {
  frame: (props, rows) => ({ props, rows }),
  row: (props, children) => ({ ...props, children }),
  button: (props) => props,
  icon: (name) => name,
  text: (text) => text,
}

function fixture(pins, wrap = false) {
  const session = { id: 'fixture', serverId: 'local', directory: '/project' }
  let routed = session
  const snapshot = {
    global: { toolbarOverflow: 'menu' },
    worktree: wrap ? { toolbarOverflow: 'wrap' } : undefined,
    catalog: { pins },
  }
  const calls = []
  const source = { id: 'lookup', name: 'Lookup', path: '/example/SKILL.md' }
  const skills = {
    writable: true,
    skills: [source],
    activate(item) {
      calls.push(item)
    },
  }
  const actions = [
    {
      id: 'session.new',
      label: 'New session',
      run() {
        calls.push('session.new')
      },
    },
  ]
  const context = {
    services: {
      Toast: {
        Show({ title }) {
          calls.push(title)
        },
      },
      Dialog: { AnyOpen: () => false, SelectAsync: async ({ options }) => options[0].value },
    },
  }

  return {
    calls,
    skills,
    source,
    switchServer() {
      routed = { ...session, serverId: 'remote' }
    },
    render: (width) =>
      runeToolbar(
        context,
        ui,
        session,
        () => routed,
        () => snapshot,
        width,
        actions,
        skills,
      ),
  }
}

const action = { kind: 'action', id: 'session.new', icon: 'plus', icons: ['plus', 'star', 'fork'], text: 'New' }
const skill = { kind: 'skill', name: 'Lookup', location: '/example/SKILL.md', icon: 'bolt', icons: [], text: 'Lookup' }

test('Rune hides empty toolbars and preserves icon order and exact Skill targets across wrapping', () => {
  expect(fixture([]).render(300)).toBeNull()
  const host = fixture([action, skill], true)
  const { rows } = host.render(160)

  expect(rows).toHaveLength(2)
  const [first] = rows[0].children
  const [second] = rows[1].children

  expect(first.children).toEqual(['plus', 'navigator-star', 'fork', 'New'])
  first.onPress()
  second.onPress()
  expect(host.calls).toEqual(['session.new', host.source])
  host.switchServer()
  first.onPress()
  expect(host.calls).toHaveLength(2)
})

test('a large wrapping toolbar stays scrollable and leaves the sidebar available', () => {
  const pins = Array.from({ length: 100 }, (_, index) => ({
    ...skill,
    location: `/synthetic/${index}`,
    text: 'Long shortcut label',
  }))
  const { props, rows } = fixture(pins, true).render(160)

  expect(props.scrollY).toBe(true)
  expect(props.maxH).toBe(96)
  expect(rows).toHaveLength(pins.length)
  expect(rows.every((row) => row.children.every((button) => button.w <= 136))).toBe(true)
})

test('Rune pin drafts preserve state icons, text-only pins and nested cancellation', async () => {
  const source = { ...action, stateIcons: { enabled: 'check' } }
  let text = ''
  const draft = createToolbarDraft([source, skill], {
    SetText(value) {
      text = value
    },
    Text: () => text,
  })
  const edit = () => draft.edit({}, () => true, [], {}, 'action:session.new')

  await edit()
  draft.remove(draft.items()[0].id)
  draft.back()
  expect(draft.pins()).toEqual([source, skill])
  await edit()
  draft.order(
    draft
      .items()
      .map((item) => item.id)
      .toReversed(),
  )
  draft.keep()
  draft.order(
    draft
      .items()
      .map((item) => item.id)
      .toReversed(),
  )
  expect(draft.pins()).toEqual([skill, { ...source, icon: 'fork', icons: ['fork', 'star', 'plus'] }])
})

test('Rune More follows the same Skill guard and rejects a changed route while selecting', async () => {
  const host = fixture([action, skill])
  const more = host.render(205).rows[0].children.at(-1)

  expect(more.key).toBe('pins-more')
  more.onPress()
  await Promise.resolve()
  expect(host.calls).toEqual([host.source])
  more.onPress()
  host.switchServer()
  await Promise.resolve()
  expect(host.calls).toHaveLength(1)
})
