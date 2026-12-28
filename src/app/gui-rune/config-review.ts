import { sameRuneSession } from './route'
import { runeRoutingSource, runeTodoSources } from './server-config'

const setting = '"todo": true'

export function createRuneConfigReview(context: WindowContext, routed: () => Session | undefined, refresh: () => void) {
  const { Dialog, Server, Servers, Sessions, System, Toast } = context.services
  let generation = 0
  let busy = false
  let disposed = false
  let last = routed()

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (!sameRuneSession(last, next)) generation++

    last = next
  })
  Server.Connected.Connect(() => {
    generation++
  })
  context.Disposing.Connect(() => {
    disposed = true
  })

  return async (session: Session, routing?: { name: string; mode: 'code' | 'direct' }) => {
    const revision = generation
    const current = () =>
      !disposed &&
      generation === revision &&
      sameRuneSession(session, routed()) &&
      Servers.List().some((item) => item.key === session.serverId && item.state === 'ready')
    const server = Servers.List().find((item) => item.key === session.serverId && item.state === 'ready')

    if (!server || !current() || busy || Dialog.AnyOpen()) return

    const read = async () => {
      const path = `/api/config?location%5Bdirectory%5D=${Server.EncodeUri(session.directory)}`
      const response = await Server.RequestAsync('GET', path, undefined, { server: session.serverId })
      const location = response.json?.location

      if (!response.ok || (location && location.directory !== session.directory)) return

      return response.json?.data ?? response.json
    }

    busy = true
    try {
      const data = await read()

      if (!current()) return

      if (routing) {
        const { name, mode } = routing
        const target = runeRoutingSource(data, name)

        if (!target || target.mode !== mode) throw new Error('Review the current source')

        const change = `"codemode": ${mode === 'direct'}`
        const confirmed = await Dialog.ConfirmAsync({
          title: 'Review MCP routing',
          body: `${server.name} · ${session.directory}\n${target.file}\n\n${JSON.stringify(name)} · ${mode === 'code' ? 'Code Mode → Direct' : 'Direct → Code Mode'}\n\nSet ${change} inside the existing server definition. Keep the existing file structure. Save on the selected server, then refresh MCP. Rune only copies the setting and leaves connections unchanged.`,
          confirmLabel: 'Copy routing setting',
        })

        if (!confirmed || !current()) return

        const fresh = runeRoutingSource(await read(), name)

        if (!current()) return

        if (fresh?.signature !== target.signature || fresh.mode !== mode) throw new Error('Routing changed')

        System.CopyText(change)
        Toast.Show({ title: 'Routing setting copied. No file was changed.' })

        return
      }

      const config = runeTodoSources(data)

      if (!config || config.enabled || config.files.length === 0) {
        refresh()
        Toast.Show({
          title: config?.enabled ? 'Todo is already configured' : 'No editable Todo configuration found',
          description: config?.unavailable ?? 'Refresh Todo to check the selected server.',
        })

        return
      }

      const source = await Dialog.SelectAsync({
        title: 'Todo configuration source',
        options: config.files.map((label, index) => ({ label, value: String(index) })),
      })

      if (!current() || !source) return

      const file = config.files[Number(source)]

      if (!file) return

      const confirm = await Dialog.ConfirmAsync({
        title: 'Enable Todo manually',
        body: `${server.name} · ${session.directory}\n${file}\n\nSet experimental.todo to true. Merge ${setting} into the experimental object. Keep other settings intact.\n\nRune cannot save this file. Copy just the setting, then edit the file on the selected server and refresh Todo.`,
        confirmLabel: 'Copy setting',
      })

      if (!confirm || !current()) return

      const fresh = runeTodoSources(await read())

      if (!current()) return

      if (fresh?.signature !== config.signature) throw new Error('Configuration changed')

      System.CopyText(setting)
      Toast.Show({ title: 'Todo setting copied. No file was changed.' })
    } catch {
      if (current()) {
        refresh()
        Toast.Show({
          title: `Could not verify the ${routing ? 'MCP' : 'Todo'} source. Refresh and retry.`,
          variant: 'error',
        })
      }
    } finally {
      busy = false
    }
  }
}
