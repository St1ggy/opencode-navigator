import type { SidebarTodo } from '../../../../entities/todo/snapshot'

const icons = new Map<string, BuiltinIconName>([
  ['pending', 'status'],
  ['in_progress', 'clock'],
  ['completed', 'circle-check'],
  ['cancelled', 'circle-ban-sign'],
])

export function renderTodoRow(ui: UiLibrary, item: SidebarTodo, key: string) {
  const finished = item.status === 'completed' || item.status === 'cancelled'
  const active = item.status === 'in_progress'
  const mutedIcon = item.status === 'completed' ? 'icon-weak' : 'icon-weaker'

  return ui.row({ key, w: 'full', gap: 8, align: 'start' }, [
    ui.icon(icons.get(item.status) ?? 'status', {
      key: `todo-status-${key}`,
      size: 16,
      mt: 2,
      shrink: false,
      role: 'none',
      color: active ? 'status-warning' : mutedIcon,
    }),
    ui.rich([{ text: item.content, strike: finished }], {
      key: `todo-text-${key}`,
      label: `${item.content} · ${item.status.replaceAll('_', ' ')}`,
      color: finished ? 'text-faint' : 'text-base',
      grow: 1,
      shrink: true,
      minW: 0,
    }),
  ])
}
