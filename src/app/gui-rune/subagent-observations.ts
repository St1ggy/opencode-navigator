import type { SubagentRun, SubagentStatus, createSubagentHistoryState } from '../../entities/subagent/snapshot'
import type { RuneSubagentSession } from './subagent-catalog'
import type { RuneSubagentActivity } from './subagent-events'

type Outcome = Pick<SubagentRun, 'outcome' | 'errorMessage'>

export function createRuneSubagentObservations(history: ReturnType<typeof createSubagentHistoryState>, key: string) {
  const statuses = new Map<string, { status: SubagentStatus; awaitingReadback: boolean }>()
  const outcomes = new Map<string, Outcome>()

  return {
    receive(id: string, activity: RuneSubagentActivity, now: number) {
      const { status, error, started, timestamp } = activity
      const nativeTime = timestamp !== undefined && timestamp <= now ? timestamp : undefined
      const run = history.active(key, id)

      if (nativeTime !== undefined && run?.nativeStartedAt !== undefined && nativeTime < run.nativeStartedAt) return

      const at = nativeTime ?? now

      if (started || (status.type !== 'idle' && statuses.get(id)?.status.type === 'idle')) outcomes.delete(id)

      if (error) {
        history.observeError(key, id, error, at)
        const detail = error.data
        const message = detail && typeof detail === 'object' && 'message' in detail ? detail.message : undefined

        outcomes.set(id, {
          outcome: error.name === 'MessageAbortedError' ? 'cancelled' : 'error',
          errorMessage: typeof message === 'string' ? message : undefined,
        })
      }

      history.observeStatus(key, id, status, at, started ? nativeTime : undefined, !started)
      statuses.set(id, { status, awaitingReadback: true })
    },
    read(child: RuneSubagentSession, active: ReadonlySet<string> | undefined, now: number, freshCatalog: boolean) {
      const { id, startedAt, endedAt } = child
      const observed = statuses.get(id)

      if (!active) return observed?.status

      const running = active.has(id)

      if (observed?.awaitingReadback) {
        const observedRunning = observed.status.type !== 'idle'

        if (observedRunning !== running) return observed.status

        observed.awaitingReadback = false
      }

      const status: SubagentStatus = running ? { type: 'busy' } : { type: 'idle' }
      const run = history.active(key, id)
      const nativeStart = freshCatalog && startedAt && (!endedAt || startedAt > endedAt) ? startedAt : undefined
      const nativeEnd =
        freshCatalog && run && endedAt && endedAt >= run.startedAt && endedAt <= now ? endedAt : undefined

      if (running && !run && observed?.status.type === 'idle') outcomes.delete(id)

      if (running && observed?.status.type === 'retry') return observed.status

      history.observeStatus(key, id, status, running ? now : (nativeEnd ?? now), nativeStart, true)
      statuses.set(id, { status, awaitingReadback: false })

      return status
    },
    run: (id: string) => history.active(key, id) ?? history.recent(key).find((run) => run.sessionID === id),
    outcome: (id: string) => outcomes.get(id),
    remove(id: string) {
      statuses.delete(id)
      outcomes.delete(id)
      history.remove(key, id)
    },
    reconnect() {
      statuses.clear()
    },
  }
}
