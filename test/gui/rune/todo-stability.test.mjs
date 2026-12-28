import { expect, test } from 'bun:test'

import { createRuneMessageSource } from '../../../src/app/gui-rune/message-source'
import { createRuneTodo } from '../../../src/app/gui-rune/todo'
import { createRuneCatalogLists } from '../../../src/pages/navigator/rune'
import { renderTodoSection } from '../../../src/pages/navigator/ui/rune/todo-section'

const tasks = [
  { content: 'Pending task', status: 'pending' },
  { content: 'Active task', status: 'in_progress' },
  { content: 'Completed task', status: 'completed' },
  { content: 'Cancelled task', status: 'cancelled' },
]

function fixture() {
  const callbacks = new Map()
  const signal = (key) => ({
    Connect(callback) {
      callbacks.set(key, [...(callbacks.get(key) ?? []), callback])
    },
  })
  const fire = (key, event) => {
    const listeners = callbacks.get(key) ?? []

    for (const callback of listeners) callback(event)
  }
  const ui = {
    col: (props, children) => ({ kind: 'col', props, children }),
    row: (props, children) => ({ kind: 'row', props, children }),
    text: (content, props) => ({ kind: 'text', content, props }),
    rich: (runs, props) => ({ kind: 'rich', runs, props }),
    icon: (name, props) => ({ kind: 'icon', name, props }),
    iconButton: (props) => ({ kind: 'iconButton', props }),
    button: (props) => ({ kind: 'button', props }),
    field: (props) => ({ kind: 'field', props }),
    tabs: (props) => ({ kind: 'tabs', props }),
    loader: (props) => ({ kind: 'loader', props }),
    spacer: () => ({ kind: 'spacer' }),
  }
  let session = { id: 'synthetic', serverId: 'remote', directory: '/synthetic', messagesVersion: 1 }
  let status = 'ready'
  let pageStatus
  let identity
  let revert
  let todos = tasks
  let query = ''
  const context = {
    CreateEditor: () => ({
      Text: () => query,
      SetText: (text) => {
        query = text
      },
    }),
    CreateSignal: () => ({
      Fire() {
        // The assertions read the rendered view directly.
      },
    }),
    AddDialog({ id }) {
      expect(id).toBe('todo-archive')
    },
    Disposing: signal('dispose'),
    services: {
      Dialog: { IsOpen: () => false },
      Server: {
        Connected: signal('connection'),
        OnEvent: signal,
        EncodeUri: encodeURIComponent,
        IsLive: () => true,
        CanWrite: () => true,
        Resource(path) {
          const json = path.includes('/message?')
            ? {
                data: [
                  {
                    id: 'todo-message',
                    type: 'assistant',
                    content: [{ type: 'tool', name: 'todowrite', state: { status: 'completed', input: { todos } } }],
                  },
                ],
              }
            : { data: { id: identity ?? session.id, revert } }

          return {
            status: path.includes('/message?') ? (pageStatus ?? status) : status,
            generation: session.messagesVersion,
            json,
          }
        },
      },
      Servers: { List: () => [{ key: session.serverId, state: 'ready' }] },
      Sessions: { RoutedChanged: signal('route') },
    },
  }
  const routed = () => session
  const messages = createRuneMessageSource(context, routed)
  const panel = createRuneTodo(context, ui, routed, messages)

  return {
    panel: () => panel(session),
    snapshot(id, boundary, next) {
      identity = id
      revert = boundary
      pageStatus = next
    },
    render: (list) => ui.col({}, renderTodoSection(ui, panel(session), list).body()),
    changeMessages(nextStatus) {
      session = { ...session, messagesVersion: session.messagesVersion + 1 }
      status = nextStatus
    },
    replaceTodos(next) {
      todos = next
      status = 'ready'
    },
    stageRevert(serverId = session.serverId) {
      if (serverId === session.serverId) revert = { messageID: 'todo-message' }

      fire('session.revert.', { type: 'session.revert.staged', serverId, data: { sessionID: session.id } })
    },
    switchServer() {
      session = { ...session, serverId: 'local' }
      fire('route')
    },
  }
}

function descendants(node, kind) {
  return [node, ...(node.children ?? []).filter(Boolean).flatMap((child) => descendants(child, kind))].filter(
    (child) => child.kind === kind,
  )
}

test('Todo limits apply after filtering and grouping without changing progress or hiding matching rows', () => {
  const host = fixture()
  const list = createRuneCatalogLists(() => {}).scope({ todo: 1 })
  const render = () => host.render(list)
  const rows = () => descendants(render(), 'rich').map((row) => row.runs[0].text)
  const more = () => descendants(render(), 'button').find((node) => node.props.key === 'todo-show-more')

  expect(rows()).toEqual(['Active task'])
  expect(descendants(render(), 'text').map((node) => node.content)).toContain('1 completed of 4')
  expect(more().props.text).toBe('Show 3 more')
  more().props.onPress()
  expect(rows()).toHaveLength(4)
  host.panel().setMode('finished')
  expect(rows()).toEqual(['Completed task'])
  host.panel().editor.SetText('cancelled')
  expect(rows()).toEqual(['Cancelled task'])
  expect(more()).toBeUndefined()
})

test('ordinary message updates keep the Todo rows and selected filter mounted until a new snapshot', () => {
  const host = fixture()
  const body = () => descendants(host.render(), 'col').find((node) => node.props.key === 'todo-tasks')

  host.panel().setMode('active')
  host.panel().editor.SetText('task')
  const original = body()

  expect(descendants(original, 'rich')).toHaveLength(2)
  host.changeMessages('loading')
  expect(JSON.stringify(body())).toBe(JSON.stringify(original))
  expect(host.panel().editor.Text()).toBe('task')
  expect(host.panel().state.todos).toEqual(tasks)
  host.replaceTodos([])
  expect(host.panel().state).toEqual({ status: 'ready', todos: [] })
  expect(descendants(host.render(), 'rich')).toHaveLength(0)
})

test('Todo text search and tabs compose and reset when switching servers', () => {
  const host = fixture()
  const rows = () => descendants(host.render(), 'rich').map((row) => row.runs[0].text)

  host.panel().editor.SetText('PENDING')
  expect(rows()).toEqual(['Pending task'])
  host.panel().setMode('finished')
  expect(rows()).toEqual([])
  host.switchServer()
  expect(host.panel().mode).toBe('all')
  expect(host.panel().editor.Text()).toBe('')
  expect(rows()).toHaveLength(4)
})

test('retained Todo rows never cross a revert boundary or selected-server change', () => {
  const host = fixture()

  expect(host.panel().state.todos).toEqual(tasks)
  host.changeMessages('loading')
  host.stageRevert('unrelated-server')
  expect(host.panel().state.todos).toEqual(tasks)
  host.stageRevert()
  expect(host.panel().state.todos).toBeUndefined()
  host.changeMessages('ready')
  expect(host.panel().state.todos).toEqual([])
  host.changeMessages('loading')
  host.switchServer()
  expect(host.panel().state.todos).toBeUndefined()
})

test('a late revert snapshot invalidates cached Todo before the messages arrive even without the event', () => {
  const host = fixture()

  expect(host.panel().state.todos).toEqual(tasks)
  host.snapshot('synthetic', { messageID: 'todo-message' }, 'loading')
  expect(host.panel().state).toEqual({ status: 'loading' })
  host.snapshot('synthetic', { messageID: 'todo-message' }, 'error')
  expect(host.panel().state).toEqual({ status: 'error' })
  host.snapshot('synthetic', { messageID: 'todo-message' }, 'ready')
  expect(host.panel().state.todos).toEqual([])
})

test('foreign session metadata and malformed revert boundaries cannot expose Todo history', () => {
  for (const [id, boundary] of [
    ['other', undefined],
    ['synthetic', {}],
    ['synthetic', { messageID: '' }],
  ]) {
    const host = fixture()

    expect(host.panel().state.todos).toEqual(tasks)
    host.snapshot(id, boundary, 'ready')
    expect(host.panel().state).toEqual({ status: 'error' })
  }
})

test('Rune Todo rows render a distinct native status icon in a fixed slot', () => {
  const tree = fixture().render()
  const icons = descendants(tree, 'icon').filter((icon) => icon.props.size === 16)
  const completed = descendants(tree, 'rich').find((row) => row.props.label.startsWith('Completed task'))

  expect(icons).toHaveLength(4)
  expect(new Set(icons.map((icon) => icon.name)).size).toBe(4)
  expect(completed.runs[0].strike).toBe(true)
  for (const [name, tone] of [
    ['status', 'info'],
    ['clock', 'warning'],
    ['circle-check', 'success'],
    ['circle-ban-sign', 'danger'],
  ]) {
    const icon = icons.find((item) => item.name === name)
    const row = descendants(tree, 'row').find((item) => item.children.includes(icon))

    expect(icon.props.color).toBe(`status-${tone}`)
    expect(row.props.fill).toBe(`status-${tone}-bg`)
  }
})
