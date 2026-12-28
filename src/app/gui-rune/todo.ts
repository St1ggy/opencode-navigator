import { sameRuneSession } from './route'
import { readRuneTodoSnapshot } from './todo-snapshot'

import type { SidebarTodo, TodoViewMode } from '../../entities/todo/snapshot'
import type { RuneTodoPanel, RuneTodoState } from '../../pages/navigator/rune'
import type { RuneMessageSource } from './message-source'

const pagesPerSearch = 2

export function createRuneTodo(
  context: WindowContext,
  ui: UiLibrary,
  routed: () => Session | undefined,
  messages: RuneMessageSource,
) {
  const { Dialog, Server, Sessions, Toast } = context.services
  const changed = context.CreateSignal()
  const editor = context.CreateEditor()
  let target = routed()
  let epoch = 0
  let pages = pagesPerSearch
  let mode: TodoViewMode = 'all'
  let cached: { historyEpoch: number; todos: readonly SidebarTodo[] } | undefined
  let archive: readonly SidebarTodo[] = []
  let readingArchive = false
  let disposed = false

  function leave() {
    epoch++
    cached = undefined
    archive = []
    readingArchive = false

    if (Dialog.IsOpen('todo-archive')) Dialog.Close()
  }

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(target, next)) return

    target = next
    pages = pagesPerSearch
    mode = 'all'
    editor.SetText('')
    leave()
  })

  Server.Connected.Connect(leave)
  context.Disposing.Connect(() => {
    disposed = true
  })

  context.AddDialog({
    id: 'todo-archive',
    title: 'Navigator Todo archive',
    render: () =>
      ui.col({ gap: 8, pad: 12, scrollY: true, maxH: 360 }, [
        ui.text('Read-only tasks from earlier versions of Navigator.'),
        ...(archive.length > 0
          ? archive.map((item) => ui.text(`${item.content} · ${item.status.replaceAll('_', ' ')}`))
          : [ui.text('No archived tasks for this session.', { color: 'text-weak' })]),
        ui.button({
          key: 'close-todo-archive',
          text: 'Close',
          label: 'Close Todo archive',
          onPress: () => Dialog.Close(),
        }),
      ]),
  })

  function readState(snapshot: ReturnType<RuneMessageSource['snapshot']>): RuneTodoState {
    if (!snapshot) return { status: 'unavailable' }

    const state = readRuneTodoSnapshot(snapshot.read, snapshot.path, pages)

    if (state.status === 'ready') {
      cached = { historyEpoch: snapshot.historyEpoch, todos: state.todos }

      return state
    }

    // Keep only a complete projection from this route and revert boundary.
    return cached?.historyEpoch === snapshot.historyEpoch ? { ...state, todos: cached.todos } : state
  }

  return function todoPanel(session: Session): RuneTodoPanel {
    const currentEpoch = epoch
    const current = () => !disposed && epoch === currentEpoch && sameRuneSession(session, routed())
    const snapshot = current() ? messages.snapshot(session) : undefined
    const options = { server: session.serverId }

    return {
      state: readState(snapshot),
      mode,
      editor,
      setMode: (next) => {
        if (!current()) return

        mode = next
        changed.Fire()
      },
      refresh: () => {
        if (current()) messages.refresh()
      },
      more: () => {
        if (!current()) return

        pages += pagesPerSearch
        changed.Fire()
      },
      archiveAvailable: Boolean(snapshot) && !readingArchive && Server.IsLive() && Server.CanWrite(),
      async openArchive() {
        if (!current() || readingArchive || !Server.IsLive() || !Server.CanWrite()) return

        readingArchive = true
        changed.Fire()
        try {
          const response = await Server.RpcAsync(
            'opencode-navigator.todo',
            'list',
            { sessionID: session.id },
            { ...options, directory: session.directory },
          )

          if (!current()) return

          if (!response.ok || !Array.isArray(response.json?.output?.todos)) throw new Error('Archive unavailable')

          archive = response.json.output.todos
          Dialog.Open('todo-archive')
        } catch {
          if (current()) Toast.Show({ title: 'Could not load the Todo archive', variant: 'error' })
        } finally {
          if (current()) {
            readingArchive = false
            changed.Fire()
          }
        }
      },
    }
  }
}
