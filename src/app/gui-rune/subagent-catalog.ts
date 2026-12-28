import type { SubagentSession } from '../../entities/subagent/snapshot'

export type RuneSubagentSession = SubagentSession & { startedAt?: number; endedAt?: number }

function timestamp(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

function directChild(value: unknown, parent: Session): RuneSubagentSession[] {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string') return []

  if (!('parentID' in value) || value.parentID !== parent.id) return []

  const time = 'time' in value && value.time && typeof value.time === 'object' ? value.time : {}
  const location = 'location' in value && value.location
  const created = timestamp('created' in time && time.created)
  const updated = timestamp('updated' in time && time.updated)
  const directory =
    location && typeof location === 'object' && 'directory' in location && typeof location.directory === 'string'
      ? location.directory
      : parent.directory

  return [
    {
      id: value.id,
      parentID: parent.id,
      title: 'title' in value && typeof value.title === 'string' ? value.title : 'Untitled session',
      directory,
      time: { created: created ?? 0, updated: updated ?? created ?? 0 },
      startedAt: timestamp('busy' in time && time.busy),
      endedAt: timestamp('idle' in time && time.idle),
    },
  ]
}

export function readRuneSubagentCatalog(server: ServerService, parent: Session, version: number) {
  const rows = new Map<string, RuneSubagentSession>()
  const cursors = new Set<string>()
  let query = `parentID=${server.EncodeUri(parent.id)}`

  for (;;) {
    const page = server.Resource(`/api/session?limit=100&${query}`, version, false, { server: parent.serverId })

    if (page.status !== 'ready') return { status: page.status }

    if (!Array.isArray(page.json?.data)) return { status: 'error' as const }

    const entries: unknown[] = page.json.data
    const children = entries.flatMap((item) => directChild(item, parent))

    for (const child of children) rows.set(child.id, child)

    const cursor: unknown = page.json?.cursor?.next

    if (typeof cursor !== 'string' || !cursor) return { status: 'ready' as const, rows }

    if (cursors.has(cursor)) return { status: 'error' as const }

    cursors.add(cursor)
    query = `cursor=${server.EncodeUri(cursor)}`
  }
}

export function readRuneActiveSessions(value: unknown): ReadonlySet<string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return

  const ids = new Set<string>()

  for (const [id, status] of Object.entries(value)) {
    if (!status || typeof status !== 'object' || status.type !== 'running') return

    ids.add(id)
  }

  return ids
}
