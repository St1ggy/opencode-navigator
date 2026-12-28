import { buildTodoView } from '../../../../entities/todo/snapshot'

import { renderRuneCatalogOverflow } from './catalog-list'
import { renderTodoRow } from './todo-row'
import { todoSetupHint, todoTabs } from './todo-tabs'

import type { SidebarTodo, TodoViewMode } from '../../../../entities/todo/snapshot'
import type { RuneCatalogList } from './catalog-list'

export type RuneTodoState =
  | { status: 'loading' | 'error' | 'unavailable' | 'more'; todos?: readonly SidebarTodo[] }
  | { status: 'ready'; todos: readonly SidebarTodo[] }

export type RuneTodoPanel = {
  configured?: boolean
  configFailed?: boolean
  setup?: () => void
  state: RuneTodoState
  mode: TodoViewMode
  editor: Editor
  setMode: (mode: TodoViewMode) => void
  refresh: () => void
  more: () => void
  archiveAvailable: boolean
  openArchive: () => Promise<void>
}

function renderTasks(
  ui: UiLibrary,
  panel: RuneTodoPanel,
  todos: readonly SidebarTodo[],
  query: string,
  list?: RuneCatalogList,
) {
  const { groups, counts, rows } = buildTodoView(todos, panel.mode)
  const view = list?.('todo', rows, `${panel.mode}:${query}`)
  const visible =
    view && view.hidden && !view.expanded
      ? buildTodoView(
          view.rows.map(({ item }) => item),
          panel.mode,
        ).groups
      : groups

  return ui.col({ key: 'todo-tasks', gap: 8, w: 'full' }, [
    ui.field({
      key: 'todo-query',
      w: 'full',
      minW: 0,
      editor: panel.editor,
      icon: 'magnifying-glass',
      placeholder: 'Filter tasks',
      label: 'Filter Todo',
      clearable: query.length > 0,
    }),
    todoTabs(ui, panel.mode, panel.setMode),
    groups.length > 0
      ? ui.text(`${counts.completed} completed of ${counts.all}`, { color: 'text-weak', size: 12 })
      : ui.text('No matching tasks. Manage Todo through chat.', { color: 'text-weak' }),
    ...visible.map(({ title, items }) =>
      ui.col({ key: title, gap: 4, w: 'full' }, [
        ui.text(title, { color: 'text-weak', size: 12 }),
        ...items.map((item, index) => renderTodoRow(ui, item, `${index}:${item.content}`)),
      ]),
    ),
    view ? renderRuneCatalogOverflow(ui, 'todo', view) : null,
  ])
}

export function renderTodoSection(ui: UiLibrary, panel: RuneTodoPanel, list?: RuneCatalogList) {
  const { status, todos } = panel.state
  const query = panel.editor.Text()
  const search = query.toLowerCase()
  const filtered = todos?.filter((item) => item.content.toLowerCase().includes(search))
  const error = todos
    ? 'Could not refresh Todo. Showing the last loaded tasks.'
    : 'Could not read the latest Todo state.'

  return {
    count: filtered?.length,
    actions: [
      ui.iconButton({
        key: 'todo-refresh',
        icon: 'refresh',
        size: 'small',
        label: 'Refresh Todo',
        help: 'Refresh Todo',
        disabled: status === 'loading' || status === 'unavailable',
        onPress: panel.refresh,
      }),
    ],
    body: () => [
      filtered ? renderTasks(ui, panel, filtered, query, list) : null,
      panel.configFailed
        ? ui.text('Could not read Todo configuration. Refresh Todo to retry.', { color: 'status-warning', wrap: true })
        : null,
      panel.configured === false ? ui.text(todoSetupHint, { color: 'text-weak', size: 12 }) : null,
      status === 'loading' && !todos ? ui.loader({ label: 'Loading Todo' }) : null,
      status === 'unavailable' ? ui.text('The selected server is unavailable.', { color: 'text-weak' }) : null,
      status === 'error' ? ui.text(error, { color: 'status-warning' }) : null,
      status === 'more'
        ? ui.button({ key: 'todo-older', text: 'Search older Todo history', onPress: panel.more })
        : null,
      ui.row({ justify: 'start', wrap: true, gap: 4 }, [
        panel.configured === false && panel.setup
          ? ui.button({ key: 'todo-setup', text: 'Todo setup', size: 'small', onPress: panel.setup })
          : null,
        ui.button({
          key: 'todo-archive',
          text: 'Legacy archive',
          label: 'Open Todo archive',
          size: 'small',
          variant: 'ghost-muted',
          disabled: !panel.archiveAvailable,
          onPress: () => void panel.openArchive(),
        }),
      ]),
    ],
  }
}
