import { readMcpCatalog } from '../../entities/mcp/catalog'

import { sameRuneSession, sameRuneWorkspace } from './route'

import type { RuneMcpPanel } from '../../pages/navigator/rune'

export function createRuneMcp(context: WindowContext, routed: () => Session | undefined) {
  const { Dialog, Server, Servers, Sessions, Toast } = context.services
  const changed = context.CreateSignal()
  const pending = new Set<string>()
  let disposed = false
  let version = 0
  let routeVersion = 0
  let lastRoute = routed()
  let snapshot: { target: Session; rows: NonNullable<ReturnType<typeof readMcpCatalog>> } | undefined

  function refresh() {
    version++
    changed.Fire()
  }

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(lastRoute, next)) return

    lastRoute = next
    routeVersion++
    refresh()
  })

  Server.Connected.Connect(() => {
    routeVersion++
    snapshot = undefined
    refresh()
  })
  context.Disposing.Connect(() => {
    disposed = true
  })
  Server.OnEvent('mcp.', { server: '*' }).Connect((event) => {
    const session = routed()

    if (session?.serverId === event.serverId && (!event.directory || event.directory === session.directory)) refresh()
  })

  function panel(session: Session): RuneMcpPanel {
    const ready = Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')
    const query = `location%5Bdirectory%5D=${Server.EncodeUri(session.directory)}`
    const path = `/api/mcp?${query}`
    const options = { server: session.serverId }
    const catalog = ready ? Server.Resource(path, version, false, options) : undefined
    const capturedRoute = routeVersion
    const key = (name: string) => JSON.stringify([session.serverId, session.directory, name])
    const isCurrent = () => !disposed && capturedRoute === routeVersion && sameRuneSession(session, routed())

    if (catalog?.status === 'ready') {
      const rows = readMcpCatalog(catalog.json?.data)

      snapshot = rows ? { target: session, rows } : undefined
    }

    return {
      catalog,
      rows: snapshot && catalog && sameRuneWorkspace(snapshot.target, session) ? snapshot.rows : undefined,
      writable: ready && catalog?.status === 'ready' && Server.IsLive() && Server.CanWrite(),
      pending: (name) => pending.has(key(name)),
      refresh: () => {
        if (isCurrent()) refresh()
      },
      details: async (name, message) => {
        if (isCurrent()) await Dialog.AlertAsync({ title: name, body: message })
      },
      async setConnected(name, connected) {
        const operation = key(name)

        if (!isCurrent() || pending.has(operation) || !Server.IsLive() || !Server.CanWrite()) return

        const resource = Server.Resource(path, version, false, options)
        const current =
          resource.status === 'ready' && readMcpCatalog(resource.json?.data)?.find((item) => item.name === name)

        if (
          !current ||
          (current.status !== 'connected' && current.status !== 'disabled' && current.status !== 'failed')
        )
          return

        const alreadyConnected = current.status === 'connected'

        if (alreadyConnected === connected) return

        pending.add(operation)
        changed.Fire()
        try {
          const action = connected ? 'connect' : 'disconnect'
          const response = await Server.RequestAsync(
            'POST',
            `/api/experimental/mcp/${Server.EncodeUri(name)}/${action}?${query}`,
            undefined,
            options,
          )

          if (!response.ok && isCurrent())
            Toast.Show({
              title: `Could not ${action} ${name}`,
              description: `Server response: ${response.status || 'unavailable'}`,
              variant: 'error',
            })
        } catch {
          if (isCurrent()) Toast.Show({ title: `Could not change ${name}`, variant: 'error' })
        } finally {
          pending.delete(operation)

          if (!disposed && sameRuneWorkspace(session, routed())) refresh()
        }
      },
    }
  }

  return { panel }
}
