import { sameRuneSession } from './route'

// Todo and Execute activity must agree on the version of each host-cached read.
export function createRuneMessageSource(context: WindowContext, routed: () => Session | undefined) {
  const { Server, Servers, Sessions } = context.services
  const changed = context.CreateSignal()
  let last = routed()
  let revision = 0

  function refresh() {
    revision++
    changed.Fire()
  }

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(last, next)) return

    last = next
    refresh()
  })
  Server.Connected.Connect(refresh)
  Server.OnEvent('session.revert.', { server: '*' }).Connect((event) => {
    const session = routed()

    if (session?.serverId === event.serverId && session.id === event.data?.sessionID) refresh()
  })

  return {
    refresh,
    snapshot(session: Session) {
      if (Servers.List().every((server) => server.key !== session.serverId || server.state !== 'ready')) return

      const path = `/api/session/${Server.EncodeUri(session.id)}`
      const options = { server: session.serverId }
      const version = `${revision}:${session.messagesVersion}`

      return { path, read: (url: string) => Server.Resource(url, version, false, options) }
    },
  }
}

export type RuneMessageSource = ReturnType<typeof createRuneMessageSource>
