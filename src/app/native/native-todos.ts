import { todosFromCompletedWrite } from '../../entities/todo/snapshot'

import type { SidebarTodo } from '../../entities/todo/model'
import type { SessionMessageInfo } from '@opencode/client'

export function nativeTodos(messages: readonly SessionMessageInfo[], boundary?: string): readonly SidebarTodo[] {
  const boundaryIndex = boundary ? messages.findIndex((message) => message.id === boundary) : -1
  const end = boundaryIndex === -1 ? messages.length : boundaryIndex

  for (let index = end - 1; index >= 0; index--) {
    const todos = todosFromCompletedWrite(messages[index])

    if (todos) return todos
  }

  return []
}
