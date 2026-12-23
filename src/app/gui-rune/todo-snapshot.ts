import { todosFromCompletedWrite } from '../../entities/todo/snapshot'

import { visitRuneMessagePages } from './message-pages'

import type { RuneTodoState } from '../../pages/navigator/rune'

export function readRuneTodoSnapshot(read: (path: string) => Resource, path: string, pageLimit: number): RuneTodoState {
  let todos: ReturnType<typeof todosFromCompletedWrite>
  const status = visitRuneMessagePages(read, path, pageLimit, (visible) => {
    for (const message of visible) {
      todos = todosFromCompletedWrite(message)

      if (todos) return true
    }

    return false
  })

  return status === 'ready' ? { status, todos: todos ?? [] } : { status }
}
