import { sameRuneSession } from './route'

// Todo and Execute activity must agree on the version of each host-cached read.
export function createRuneMessageSource(context: WindowContext, routed: () => Session | undefined) {
  const { Server, Servers, Sessions } = context.services
  const changed = context.CreateSignal()
  let last = routed()
  let revision = 0
  let historyEpoch = 0
  let boundary: string | undefined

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

    if (session?.serverId === event.serverId && session.id === event.data?.sessionID) {
      historyEpoch++
      refresh()
    }
  })

  return {
    refresh,
    snapshot(session: Session) {
      if (Servers.List().every((server) => server.key !== session.serverId || server.state !== 'ready')) return

      const path = `/api/session/${Server.EncodeUri(session.id)}`
      const options = { server: session.serverId }
      const version = `${revision}:${session.messagesVersion}`

      const read = (url: string) => Server.Resource(url, version, false, options)
      let info = read(path)

      // Events can be missed while a window is suspended. Invalidate retained
      // rows before a changed boundary's first message page becomes available.
      if (info.status === 'ready') {
        const data = info.json?.data
        const next: unknown = data?.revert?.messageID

        if (data?.id !== session.id || (data.revert != null && (typeof next !== 'string' || !next.trim()))) {
          historyEpoch++
          info = { status: 'error', generation: info.generation }
        } else if (boundary !== next) {
          boundary = typeof next === 'string' ? next : undefined
          historyEpoch++
        }
      }

      return { path, historyEpoch, read: (url: string) => (url === path ? info : read(url)) }
    },
  }
}

export type RuneMessageSource = ReturnType<typeof createRuneMessageSource>
