import type { TodoViewMode } from '../../../../entities/todo/snapshot'

export const todoSetupHint =
  'To enable Todo in server settings, set experimental.todo to true. A launch flag can also enable it.'

const modes = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'finished', label: 'Finished' },
] as const

export function todoTabs(ui: UiLibrary, mode: TodoViewMode, select?: (mode: TodoViewMode) => void) {
  const items = modes.map(({ id, label }) => ({ id: `todo-${id}`, label, disabled: !select }))

  return ui.tabs({
    key: select ? 'todo-filters' : 'todo-loading-filters',
    size: 'small',
    value: `todo-${mode}`,
    items,
    ...(select
      ? {
          label: 'Todo filters',
          onChange: ({ value }: UiEvent) => {
            const selected = modes.find(({ id }) => `todo-${id}` === value)

            if (selected) select(selected.id)
          },
        }
      : { role: 'none' as const, opacity: 0 }),
  })
}
