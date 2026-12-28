import type { SidebarTodo } from '../../../../entities/todo/snapshot'

const styles = new Map<string, { icon: BuiltinIconName; color: Color; fill: Color }>([
  ['pending', { icon: 'status', color: 'status-info', fill: 'status-info-bg' }],
  ['in_progress', { icon: 'clock', color: 'status-warning', fill: 'status-warning-bg' }],
  ['completed', { icon: 'circle-check', color: 'status-success', fill: 'status-success-bg' }],
  ['cancelled', { icon: 'circle-ban-sign', color: 'status-danger', fill: 'status-danger-bg' }],
])

export function renderTodoRow(ui: UiLibrary, item: SidebarTodo, key: string) {
  const finished = item.status === 'completed' || item.status === 'cancelled'
  const style = styles.get(item.status)

  return ui.row({ key, w: 'full', gap: 8, align: 'start', fill: style?.fill, radius: 4, px: 6 }, [
    ui.icon(style?.icon ?? 'status', {
      key: `todo-status-${key}`,
      size: 16,
      mt: 2,
      shrink: false,
      role: 'none',
      color: style?.color ?? 'icon-weak',
    }),
    ui.rich([{ text: item.content, strike: finished }], {
      key: `todo-text-${key}`,
      label: `${item.content} · ${item.status.replaceAll('_', ' ')}`,
      color: finished ? 'text-weak' : 'text-base',
      grow: 1,
      shrink: true,
      minW: 0,
    }),
  ])
}
