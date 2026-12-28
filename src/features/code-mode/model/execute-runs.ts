export type ExecuteRun = {
  id: string
  messageID: string
  status: 'streaming' | 'running' | 'completed' | 'error'
  created: number
  started?: number
  completed?: number
  input: unknown
  output?: unknown
  error?: unknown
  nested: 'unavailable'
}

export function activeExecuteRun(run: ExecuteRun) {
  return run.status === 'running' || run.status === 'streaming'
}

export function executeActivity(
  runs: readonly ExecuteRun[],
  selected?: 'active' | 'recent',
  expanded = false,
  limit = 5,
) {
  const active = runs.filter((run) => activeExecuteRun(run))
  const recent = runs.filter((run) => !activeExecuteRun(run))
  const tab = selected ?? (active.length > 0 || runs.length === 0 ? 'active' : 'recent')
  const rows = tab === 'active' ? active : recent

  return {
    tab,
    counts: { active: active.length, recent: recent.length },
    visible: expanded || !limit ? rows : rows.slice(0, limit),
    expanded,
    extra: limit ? Math.max(0, rows.length - limit) : 0,
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function executePart(messageID: string, part: unknown): ExecuteRun[] {
  if (!object(part) || part.type !== 'tool' || part.name !== 'execute' || typeof part.id !== 'string') return []

  const { state, time } = part

  if (!object(state) || !object(time) || typeof time.created !== 'number') return []

  const { status } = state

  if (status !== 'streaming' && status !== 'running' && status !== 'completed' && status !== 'error') return []

  return [
    {
      id: `${messageID}:${part.id}`,
      messageID,
      status,
      created: time.created,
      started: typeof time.ran === 'number' ? time.ran : undefined,
      completed: typeof time.completed === 'number' ? time.completed : undefined,
      input: state.input,
      output: state.content,
      error: state.error,
      nested: 'unavailable',
    },
  ]
}

export function executeRunsFromMessages(messages: readonly unknown[]) {
  return messages
    .flatMap((message) => {
      if (!object(message) || message.type !== 'assistant' || !Array.isArray(message.content)) return []

      const { id } = message

      return typeof id === 'string' ? message.content.flatMap((part: unknown) => executePart(id, part)) : []
    })
    .sort((left, right) => right.created - left.created || left.id.localeCompare(right.id))
}
