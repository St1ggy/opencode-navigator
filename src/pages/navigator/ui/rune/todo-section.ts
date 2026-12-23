import { buildTodoView } from '../../../../entities/todo/snapshot'

import type { SidebarTodo, TodoViewMode } from '../../../../entities/todo/snapshot'

export type RuneTodoState =
  | { status: 'loading' | 'error' | 'unavailable' | 'more' }
  | { status: 'ready'; todos: readonly SidebarTodo[] }

export type RuneTodoPanel = {
  state: RuneTodoState
  mode: TodoViewMode
  setMode: (mode: TodoViewMode) => void
  refresh: () => void
  more: () => void
  archiveAvailable: boolean
  openArchive: () => Promise<void>
}

function renderTasks(ui: UiLibrary, panel: RuneTodoPanel) {
  const { state } = panel

  if (state.status === 'loading') return ui.loader({ label: 'Loading Todo' })

  if (state.status === 'unavailable') return ui.text('The selected server is unavailable.', { color: 'text-weak' })

  if (state.status === 'error') return ui.text('Could not read the latest Todo state.', { color: 'text-weak' })

  if (state.status === 'more')
    return ui.button({ key: 'todo-older', text: 'Search older Todo history', onPress: panel.more })

  if (state.status !== 'ready' || state.todos.length === 0)
    return ui.text('No tasks in the active history. Edit tasks through the native Todo tool in chat.', {
      color: 'text-weak',
    })

  const { groups, counts } = buildTodoView(state.todos, panel.mode)

  return ui.col({ gap: 8, w: 'full' }, [
    ui.text(`${counts.completed} of ${counts.all} completed`, { color: 'text-weak' }),
    ui.segmented({
      key: 'todo-filters',
      value: panel.mode,
      label: 'Filter tasks',
      items: [
        { id: 'all', icon: 'list', label: `All (${counts.all})` },
        { id: 'active', icon: 'clock', label: `Active (${counts.active})` },
        { id: 'finished', icon: 'check', label: `Finished (${counts.finished})` },
      ],
      onChange: ({ value }) => {
        if (value === 'all' || value === 'active' || value === 'finished') panel.setMode(value)
      },
    }),
    ...groups.map(({ title, items }) =>
      ui.col({ gap: 4, w: 'full' }, [
        ui.text(title, { weight: 'semibold' }),
        ...items.map(({ content, status }) =>
          ui.rich([{ text: content, strike: status === 'completed' }], {
            label: `${content} · ${status.replaceAll('_', ' ')}`,
            color: status === 'completed' || status === 'cancelled' ? 'text-weak' : 'text-base',
          }),
        ),
      ]),
    ),
  ])
}

export function renderTodoSection(ui: UiLibrary, panel: RuneTodoPanel) {
  return ui.col({ gap: 8, w: 'full' }, [
    ui.row({ gap: 6, align: 'center' }, [
      ui.text('Todo', { weight: 'semibold', color: 'text-strong' }),
      ui.spacer(),
      ui.button({
        key: 'todo-archive',
        text: 'Archive',
        label: 'Open Todo archive',
        disabled: !panel.archiveAvailable,
        onPress: () => void panel.openArchive(),
      }),
      ui.button({
        key: 'todo-refresh',
        text: 'Refresh',
        label: 'Refresh Todo',
        disabled: panel.state.status === 'loading' || panel.state.status === 'unavailable',
        onPress: panel.refresh,
      }),
    ]),
    renderTasks(ui, panel),
  ])
}
