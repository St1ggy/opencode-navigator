import type { SidebarTodo } from './types'

const statuses = new Set(['pending', 'in_progress', 'completed', 'cancelled'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

export function todosFromCompletedWrite(message: unknown): SidebarTodo[] | undefined {
  if (!isRecord(message) || message.type !== 'assistant' || !Array.isArray(message.content)) return undefined

  for (let index = message.content.length - 1; index >= 0; index--) {
    const item: unknown = message.content[index]

    if (!isRecord(item) || item.type !== 'tool' || item.name !== 'todowrite' || !isRecord(item.state)) continue

    if (item.state.status !== 'completed') continue

    const todos = isRecord(item.state.input) ? item.state.input.todos : undefined

    if (!Array.isArray(todos)) return []

    return todos.flatMap((todo: unknown) => {
      if (!isRecord(todo) || typeof todo.content !== 'string' || !todo.content) return []

      const { content, status } = todo

      return [{ content, status: typeof status === 'string' && statuses.has(status) ? status : 'pending' }]
    })
  }

  return undefined
}
