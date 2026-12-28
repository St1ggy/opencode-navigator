import type { SubagentError, SubagentStatus } from '../../entities/subagent/snapshot'

export type RuneSubagentActivity = {
  status: SubagentStatus
  started?: boolean
  error?: SubagentError
  timestamp?: number
}

export function runeSubagentActivity(event: ServerEvent): RuneSubagentActivity | undefined {
  const data = event.data
  const timestamp: unknown = data?.eventCreated
  const eventTime = typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0 ? timestamp : undefined

  if (event.type === 'session.execution.started')
    return { status: { type: 'busy' }, started: true, timestamp: eventTime }

  if (event.type === 'session.execution.succeeded' || event.type === 'session.idle')
    return { status: { type: 'idle' }, timestamp: eventTime }

  if (event.type === 'session.execution.failed' || event.type === 'session.execution.interrupted') {
    return {
      status: { type: 'idle' },
      timestamp: eventTime,
      error: {
        name: event.type === 'session.execution.interrupted' ? 'MessageAbortedError' : 'SessionError',
        data: { message: typeof data?.error?.message === 'string' ? data.error.message : undefined },
      },
    }
  }

  if (event.type === 'session.status' && (data?.status?.type === 'busy' || data?.status?.type === 'idle'))
    return { status: { type: data.status.type } }

  const retry = event.type === 'session.status' && data?.status?.type === 'retry' ? data.status : undefined

  if (!retry && event.type !== 'session.retry.scheduled') return

  const attempt = retry?.attempt ?? data?.attempt
  const next = retry?.next ?? data?.at
  const message = retry?.message ?? data?.error?.message

  if (Number.isSafeInteger(attempt) && attempt >= 0 && Number.isFinite(next) && next > 0 && typeof message === 'string')
    return { status: { type: 'retry', attempt, next, message } }
}
