import { readMcpCatalog } from '../../entities/mcp/catalog'

import { catalogData } from './catalog-response'
import { runRuneMcpPreset } from './mcp-preset'
import { sameRuneSession, sameRuneWorkspace } from './route'

import type { RuneMcpPanel } from '../../pages/navigator/rune'
import type { DesiredMcpStates } from '../../shared/config'
import type { createRuneMcpPreferenceWriter } from './mcp-preferences'
import type { RuneMcpChange } from './mcp-preset'

type McpPanel = RuneMcpPanel & {
  mutating: boolean
  applyPreset(states: DesiredMcpStates, reviewed: RuneMcpChange[], persist?: () => Promise<void>): Promise<string[]>
  applyGroup(states: DesiredMcpStates, reviewed: RuneMcpChange[]): Promise<string[]>
}

export function createRuneMcp(
  context: WindowContext,
  routed: () => Session | undefined,
  remember?: ReturnType<typeof createRuneMcpPreferenceWriter>,
) {
  const { Dialog, Server, Servers, Sessions, Toast } = context.services
  const changed = context.CreateSignal()
  const pending = new Set<string>()
  const bulk = new Set<string>()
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

  function panel(session: Session): McpPanel {
    const ready = Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')
    const query = `location%5Bdirectory%5D=${Server.EncodeUri(session.directory)}`
    const path = `/api/mcp?${query}`
    const options = { server: session.serverId }
    let catalog = ready ? Server.Resource(path, version, false, options) : undefined
    const capturedRoute = routeVersion
    const pathKey = JSON.stringify([session.serverId, session.directory])
    const key = (name: string) => `${pathKey}:${JSON.stringify(name)}`
    const anyPending = () => [...pending].some((operation) => operation.startsWith(`${pathKey}:`))
    const isCurrent = () => !disposed && capturedRoute === routeVersion && sameRuneSession(session, routed())
    const writable = () => isCurrent() && Server.IsLive() && Server.CanWrite()

    if (catalog?.status === 'ready') {
      const rows = readMcpCatalog(catalogData(session, catalog.json))

      snapshot = rows ? { target: session, rows } : undefined

      if (!rows) catalog = { status: 'error', generation: catalog.generation }
    }

    const connections: McpPanel = {
      catalog,
      mutating: bulk.has(pathKey) || anyPending(),
      rows: snapshot && catalog && sameRuneWorkspace(snapshot.target, session) ? snapshot.rows : undefined,
      writable: ready && catalog?.status === 'ready' && Server.IsLive() && Server.CanWrite() && !bulk.has(pathKey),
      pending: (name) => pending.has(key(name)),
      refresh: () => {
        if (isCurrent()) refresh()
      },
      details: async (name, message) => {
        if (isCurrent()) await Dialog.AlertAsync({ title: name, body: message })
      },
      applyGroup(states, reviewed) {
        return connections.applyPreset(
          states,
          reviewed,
          () => remember?.(session, states, writable) ?? Promise.resolve(),
        )
      },
      async setConnected(name, connected) {
        const operation = key(name)

        if (!isCurrent() || bulk.has(pathKey) || pending.has(operation) || !Server.IsLive() || !Server.CanWrite())
          return

        const resource = Server.Resource(path, version, false, options)
        const current =
          resource.status === 'ready' &&
          readMcpCatalog(catalogData(session, resource.json))?.find((item) => item.name === name)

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
          await remember?.(session, { [name]: connected ? 'enabled' : 'disabled' }, writable)

          if (!writable()) return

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
      async applyPreset(states, reviewed, persist) {
        if (!isCurrent() || bulk.has(pathKey) || anyPending() || !Server.IsLive() || !Server.CanWrite())
          throw new Error('The selected MCP catalog is unavailable or busy. Refresh and retry.')

        bulk.add(pathKey)
        const operations = reviewed.map(({ name }) => key(name))

        for (const operation of operations) pending.add(operation)

        changed.Fire()
        try {
          return await runRuneMcpPreset({
            states,
            reviewed,
            current: writable,
            persist,
            wait: (seconds) => task.wait(seconds),
            async read() {
              const response = await Server.RequestAsync('GET', path, undefined, options)
              const rows = response.ok && readMcpCatalog(catalogData(session, response.json))

              if (!rows) throw new Error('Could not read the selected MCP catalog. Refresh and retry.')

              return rows
            },
            async mutate({ name, action }) {
              try {
                await Server.RequestAsync(
                  'POST',
                  `/api/experimental/mcp/${Server.EncodeUri(name)}/${action}?${query}`,
                  undefined,
                  options,
                )
              } catch {
                // A failed request may still have reached the server. Confirm by readback.
              }
            },
          })
        } finally {
          bulk.delete(pathKey)

          for (const operation of operations) pending.delete(operation)

          if (!disposed && sameRuneWorkspace(session, routed())) refresh()
        }
      },
    }

    return connections
  }

  return { panel }
}
