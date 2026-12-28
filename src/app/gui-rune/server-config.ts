import { routingState } from '../../features/code-mode/routing'
import { todoConfig } from '../../features/native-todo-setup/config'

import { sameRuneSession } from './route'

import type { RoutingEntry } from '../../features/code-mode/routing'
import type { ConfigDocument } from '../../features/native-todo-setup/config'

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function configurationDocuments(data: unknown) {
  if (!Array.isArray(data)) return

  const documents: (ConfigDocument & RoutingEntry)[] = []

  for (const entry of data) {
    if (!record(entry)) return

    if (entry.type === 'directory') continue

    if (entry.type !== 'document' || !record(entry.info)) return

    const { experimental, mcp } = entry.info

    if (
      experimental !== undefined &&
      (!record(experimental) || (experimental.todo !== undefined && typeof experimental.todo !== 'boolean'))
    )
      return

    if (mcp !== undefined && (!record(mcp) || (mcp.servers !== undefined && !record(mcp.servers)))) return

    documents.push({
      path: typeof entry.path === 'string' ? entry.path : undefined,
      experimental: experimental === undefined ? undefined : { todo: experimental.todo as boolean | undefined },
      servers: mcp?.servers as RoutingEntry['servers'],
    })
  }

  return documents.length > 0 ? documents : undefined
}

export function runeTodoSources(data: unknown) {
  const entries = configurationDocuments(data)

  if (!entries) return

  return todoConfig(entries.map(({ path, experimental }) => ({ path, experimental })))
}

export function runeRoutingSource(data: unknown, name: string) {
  const entries = configurationDocuments(data)

  if (!entries) return

  const state = routingState(entries, name)
  const file = state.source

  if (state.mode === 'unknown' || !file || !/\.jsonc?$/iu.test(file)) return

  const definitions = entries.filter(({ servers }) => servers && Object.hasOwn(servers, name))
  const sources = definitions.map(({ path, servers }) => {
    const definition = servers?.[name]

    if (!record(definition)) return

    return [path, definition.type, definition.codemode]
  })

  if (sources.includes(undefined) || definitions.filter(({ path }) => path === file).length !== 1) return

  return { file, mode: state.mode, signature: JSON.stringify(sources) }
}

export function runeConfiguration(data: unknown, names: readonly string[]) {
  const documents = configurationDocuments(data)

  if (!documents) return

  // Only expose flags, never server commands, headers or configuration paths.
  return {
    todo: todoConfig(documents).enabled,
    modes: new Map(names.map((name) => [name, routingState(documents, name).mode])),
  }
}

export function createRuneConfiguration(context: WindowContext, routed: () => Session | undefined) {
  const { Server, Servers } = context.services
  const changed = context.CreateSignal()
  let version = 0
  let last: { session: Session; flags: ReturnType<typeof runeConfiguration> } | undefined

  function refresh() {
    version++
    changed.Fire()
  }

  Server.Connected.Connect(() => {
    last = undefined
    refresh()
  })
  context.services.Sessions.RoutedChanged.Connect(() => {
    if (!sameRuneSession(last?.session, routed())) last = undefined
  })
  Server.OnEvent('config.updated', { server: '*' }).Connect((event) => {
    const session = routed()

    if (session?.serverId === event.serverId && (!event.directory || event.directory === session.directory)) refresh()
  })

  return {
    refresh,
    read(session: Session, names: readonly string[]) {
      if (Servers.List().every((item) => !(item.key === session.serverId && item.state === 'ready'))) return

      const path = `/api/config?location%5Bdirectory%5D=${Server.EncodeUri(session.directory)}`
      const result = Server.Resource(path, version, false, { server: session.serverId })

      if (result.status === 'loading') return sameRuneSession(last?.session, session) ? last?.flags : undefined

      last = undefined

      if (result.status !== 'ready') return null

      if (result.json?.location && result.json.location.directory !== session.directory) return null

      const flags = runeConfiguration(result.json?.data ?? result.json, names)

      if (flags) last = { session, flags }

      return flags ?? null
    },
  }
}
