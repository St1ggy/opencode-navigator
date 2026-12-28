import { expect, test } from 'bun:test'

import { readRuneActiveSessions } from '../../../src/app/gui-rune/subagent-catalog'
import { runeSubagentActivity } from '../../../src/app/gui-rune/subagent-events'
import { createRuneSubagentObservations } from '../../../src/app/gui-rune/subagent-observations'
import {
  buildSubagentView,
  countSubagentView,
  createSubagentHistoryState,
} from '../../../src/entities/subagent/snapshot'
import { describeRuneSubagent } from '../../../src/pages/navigator/rune'

const child = { id: 'child', title: 'Synthetic child', directory: '/test', time: { created: 100, updated: 500 } }

test('live Subagent events take precedence over a stale or unavailable active snapshot', () => {
  const history = createSubagentHistoryState()
  const observed = createRuneSubagentObservations(history, 'local')
  const other = createRuneSubagentObservations(history, 'remote')
  const event = (type, data = {}) => runeSubagentActivity({ type, data: { sessionID: child.id, ...data } })
  const idle = readRuneActiveSessions({})
  const running = readRuneActiveSessions({ child: { type: 'running' } })

  observed.receive(child.id, event('session.execution.started', { eventCreated: 950 }), 1000)
  expect(observed.read(child, idle, 1200, true)?.type).toBe('busy')
  expect(observed.read(child, undefined, 1200, true)?.type).toBe('busy')
  expect(observed.read(child, running, 1300, true)?.type).toBe('busy')
  expect(other.read(child, idle, 1300, true)?.type).toBe('idle')

  observed.receive(
    child.id,
    event('session.retry.scheduled', { attempt: 2, at: 4000, error: { message: 'Temporary' } }),
    2000,
  )
  expect(observed.read(child, running, 2100, true)).toEqual({
    type: 'retry',
    attempt: 2,
    next: 4000,
    message: 'Temporary',
  })

  observed.receive(
    child.id,
    event('session.execution.failed', { eventCreated: 3125, error: { message: 'Synthetic failure' } }),
    3500,
  )
  expect(observed.read(child, running, 3700, true)?.type).toBe('idle')
  expect(observed.read(child, idle, 3900, true)?.type).toBe('idle')
  const result = observed.run(child.id)

  expect(result).toMatchObject({ startedAt: 950, finishedAt: 3125, outcome: 'error', startedBeforeObservation: false })
  expect(other.run(child.id)).toBeUndefined()
  const rows = buildSubagentView([], [{ session: child, status: { type: 'idle' }, run: result }])

  expect(countSubagentView(rows, 'synthetic failure')).toEqual({ all: 1, active: 0, recent: 1, errors: 1 })
  expect(countSubagentView(rows, 'other').errors).toBe(0)
})

test('an active snapshot with no good start time stays approximate, and an unreadable snapshot never finishes a run', () => {
  const observed = createRuneSubagentObservations(createSubagentHistoryState(), 'local')
  const activity = readRuneActiveSessions({ child: { type: 'running' } })

  observed.read(child, activity, 2000, true)
  observed.reconnect()
  const malformed = readRuneActiveSessions({ child: false })
  const status = observed.read(child, malformed, 3500, true)

  expect(status).toBeUndefined()
  expect(observed.run(child.id)).toMatchObject({ startedAt: 2000, startedBeforeObservation: true })
  expect(observed.run(child.id)?.finishedAt).toBeUndefined()
  expect(
    describeRuneSubagent(
      { session: child, status: { type: 'busy' }, run: observed.run(child.id), statusUnknown: false },
      3700,
    ),
  ).toBe('Running · Observed for 1s')
})
