import { sameRuneSession } from './route'

import type { RuneSubagentsPanel } from '../../pages/navigator/rune'

type Child = { id: string; title: string }

const catalogEvents = new Set([
  'session.created',
  'session.forked',
  'session.deleted',
  'session.moved',
  'session.renamed',
])

function readChild(value: unknown, parentID: string): Child[] {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string') return []

  if (!('parentID' in value) || value.parentID !== parentID || !('title' in value) || typeof value.title !== 'string')
    return []

  return [{ id: value.id, title: value.title }]
}

export function createRuneSubagents(context: WindowContext, routed: () => Session | undefined) {
  const { Server, Servers, Sessions, Tabs } = context.services
  const changed = context.CreateSignal()
  let version = 0
  let activityVersion = 0
  let known = new Set<string>()
  let last = routed()

  function refresh() {
    version++
    activityVersion++
    changed.Fire()
  }

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(last, next)) return

    last = next
    known = new Set()
    refresh()
  })
  Server.Connected.Connect(refresh)
  Server.OnEvent('session.', { server: '*' }).Connect((event) => {
    const target = routed()

    if (target?.serverId !== event.serverId) return

    const child = known.has(event.data?.sessionID)

    if (catalogEvents.has(event.type) && (child || event.data?.parentID === target.id)) refresh()
    else if (child && event.type.startsWith('session.execution.')) {
      activityVersion++
      changed.Fire()
    }
  })

  return function subagentsPanel(session: Session): RuneSubagentsPanel {
    const ready = Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')
    const actions = {
      refresh: () => {
        if (sameRuneSession(session, routed())) refresh()
      },
      open: (id: string) => {
        if (sameRuneSession(session, routed())) Tabs.Open({ server: session.serverId, sessionId: id })
      },
    }

    if (!ready) return { ...actions, status: 'unavailable', rows: [] }

    const options = { server: session.serverId }
    const rows = new Map<string, Child>()
    const cursors = new Set<string>()
    let query = `parentID=${Server.EncodeUri(session.id)}`

    for (;;) {
      const page = Server.Resource(`/api/session?limit=100&${query}`, version, false, options)

      if (page.status !== 'ready') return { ...actions, status: page.status, rows: [] }

      if (!Array.isArray(page.json?.data)) return { ...actions, status: 'error', rows: [] }

      const entries: unknown[] = page.json.data
      const children = entries.flatMap((item) => readChild(item, session.id))

      for (const child of children) {
        rows.set(child.id, child)
      }

      const cursor: unknown = page.json?.cursor?.next

      if (typeof cursor !== 'string' || !cursor) break

      if (cursors.has(cursor)) return { ...actions, status: 'error', rows: [] }

      cursors.add(cursor)
      query = `cursor=${Server.EncodeUri(cursor)}`
    }

    known = new Set(rows.keys())

    const activity = rows.size > 0 ? Server.Resource('/api/session/active', activityVersion, false, options) : undefined
    const running: unknown = activity?.status === 'ready' ? activity.json?.data : undefined

    return {
      ...actions,
      status: 'ready',
      rows: [...rows.values()].map((child) => {
        const cached = Sessions.Get(child.id, session.serverId)

        return {
          ...child,
          title: cached?.title || child.title,
          busy: running && typeof running === 'object' ? Object.hasOwn(running, child.id) : cached?.busy,
        }
      }),
    }
  }
}
