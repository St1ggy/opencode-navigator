import { executeRunsFromMessages } from '../../features/code-mode/activity'

import type { SessionMessageInfo } from '@opencode/client'

export function nativeExecuteRuns(messages: SessionMessageInfo[], boundary?: string) {
  const index = boundary ? messages.findIndex((message) => message.id === boundary) : -1

  return executeRunsFromMessages(index < 0 ? messages : messages.slice(0, index))
}
