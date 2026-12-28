import { createSubagentHistoryState } from '../../entities/subagent/snapshot'

import { sameRuneSession } from './route'
import { readRuneActiveSessions, readRuneSubagentCatalog } from './subagent-catalog'
import { runeSubagentActivity } from './subagent-events'
import { createRuneSubagentObservations } from './subagent-observations'

import type { RuneSubagentMode, RuneSubagentsPanel } from '../../pages/navigator/rune'
import type { RuneSubagentSession } from './subagent-catalog'

const catalogEvents = new Set([
  'session.created',
  'session.forked',
  'session.deleted',
  'session.moved',
  'session.renamed',
  'session.metadata.updated',
])

function subagentState(session: Session, history: ReturnType<typeof createSubagentHistoryState>) {
  const key = JSON.stringify([session.serverId, session.directory, session.id])

  return {
    session,
    catalog: new Map<string, RuneSubagentSession>(),
    catalogLoaded: false,
    discovered: new Set<string>(),
    deleted: new Set<string>(),
    mode: 'active' as RuneSubagentMode,
    observations: createRuneSubagentObservations(history, key),
  }
}

export function createRuneSubagents(
  context: WindowContext,
  routed: () => Session | undefined,
  observing: (session: Session) => boolean = () => false,
) {
  const { Server, Servers, Sessions, Tabs } = context.services
  const changed = context.CreateSignal()
  const history = createSubagentHistoryState()
  let version = 0
  let activityVersion = 0
  let state: ReturnType<typeof subagentState> | undefined
  let disposed = false
  let timer: TaskHandle | undefined
  let nextRefresh = 0
  const ready = (session: Session) =>
    Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')

  function refresh() {
    version++
    activityVersion++
    nextRefresh = Date.now() + 5000
    changed.Fire()
  }

  function stop() {
    timer?.cancel()
    timer = undefined
  }

  function sync() {
    const target = routed()

    if (!sameRuneSession(state?.session, target)) {
      stop()
      state = target && subagentState(target, history)
      refresh()
    }

    return state
  }

  function tick(session: Session, hasActiveRuns: boolean) {
    if (timer || !observing(session)) return

    timer = task.delay(hasActiveRuns ? 1 : 5, () => {
      timer = undefined

      if (disposed || !sameRuneSession(session, routed()) || !observing(session)) return

      if (Date.now() >= nextRefresh) refresh()
      else changed.Fire()
    })
  }

  Sessions.RoutedChanged.Connect(sync)
  Server.Connected.Connect(() => {
    state?.observations.reconnect()
    refresh()
  })
  context.Disposing.Connect(() => {
    disposed = true
    stop()
  })

  Server.OnEvent('session.', { server: '*' }).Connect((event) => {
    const current = state
    const id: unknown = event.data?.sessionID

    if (!current || typeof id !== 'string' || event.serverId !== current.session.serverId) return

    const child = current.catalog.get(id)
    const cached = Sessions.Get(id, current.session.serverId)
    const belongs =
      child !== undefined ||
      current.discovered.has(id) ||
      cached?.parentId === current.session.id ||
      event.data?.parentID === current.session.id

    if (!belongs || current.deleted.has(id)) return

    if (catalogEvents.has(event.type)) {
      if (event.type === 'session.deleted') {
        current.deleted.add(id)
        current.discovered.delete(id)
        current.catalog.delete(id)
        current.observations.remove(id)
      } else current.discovered.add(id)

      refresh()

      return
    }

    const directory = child?.directory ?? cached?.directory ?? current.session.directory

    if (event.directory && event.directory !== directory) return

    const activity = runeSubagentActivity(event)

    if (!activity) return

    current.observations.receive(id, activity, Date.now())

    if (activity.started || activity.status.type === 'idle') version++

    activityVersion++
    stop()
    changed.Fire()
  })

  return function subagentsPanel(session: Session): RuneSubagentsPanel {
    const current = state ?? sync()
    const now = Date.now()
    const isCurrent = () => !disposed && state === current && sameRuneSession(session, routed())
    const actions = {
      now,
      mode: current?.mode ?? ('active' as const),
      setMode: (mode: RuneSubagentMode) => {
        if (!current || !isCurrent()) return

        current.mode = mode
        changed.Fire()
      },
      refresh: () => {
        if (isCurrent()) refresh()
      },
      open: (id: string) => {
        if (isCurrent() && current?.catalog.has(id) && ready(session))
          Tabs.Open({ server: session.serverId, sessionId: id })
      },
    }

    if (!current || !isCurrent() || !ready(session)) return { ...actions, status: 'unavailable', rows: [] }

    const catalog = readRuneSubagentCatalog(Server, session, version)

    if (catalog.rows) {
      for (const id of current.deleted) catalog.rows.delete(id)

      current.catalog = catalog.rows
      current.catalogLoaded = true
    }

    const activity =
      current.catalog.size > 0
        ? Server.Resource('/api/session/active', activityVersion, false, { server: session.serverId })
        : undefined
    const active = activity?.status === 'ready' ? readRuneActiveSessions(activity.json?.data) : undefined
    const rows = [...current.catalog.values()].map((child) => {
      const cached = Sessions.Get(child.id, session.serverId)
      const status = current.observations.read(child, active, now, catalog.rows !== undefined)

      return {
        session: { ...child, title: cached?.title || child.title },
        status: status ?? ({ type: 'idle' } as const),
        statusUnknown: status === undefined,
        run: current.observations.run(child.id),
        outcome: current.observations.outcome(child.id),
      }
    })

    tick(
      session,
      rows.some((row) => row.run && row.run.finishedAt === undefined),
    )

    return {
      ...actions,
      status: catalog.status === 'loading' && current.catalogLoaded ? 'ready' : catalog.status,
      activityError: activity?.status === 'error' || (activity?.status === 'ready' && !active),
      rows,
    }
  }
}
