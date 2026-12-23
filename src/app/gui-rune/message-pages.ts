// The public cursor is newest-first. Entries at or after a staged revert are hidden.
export function visitRuneMessagePages(
  read: (path: string) => Resource,
  path: string,
  pageLimit: number,
  visit: (visible: readonly unknown[]) => boolean,
): ResourceStatus | 'more' {
  const info = read(path)

  if (info.status !== 'ready') return info.status

  if (typeof info.json?.data?.id !== 'string') return 'error'

  const boundary: unknown = info.json.data.revert?.messageID
  const cursors = new Set<string>()
  let visible = typeof boundary !== 'string'
  let query = 'order=desc'

  for (let page = 0; page < pageLimit; page++) {
    const resource = read(`${path}/message?limit=100&${query}`)

    if (resource.status !== 'ready') return resource.status

    if (!Array.isArray(resource.json?.data)) return 'error'

    const messages: unknown[] = resource.json.data
    const boundaryIndex = visible
      ? -1
      : messages.findIndex(
          (message) => message && typeof message === 'object' && 'id' in message && message.id === boundary,
        )

    if (boundaryIndex >= 0) visible = true

    if (visible && visit(boundaryIndex < 0 ? messages : messages.slice(boundaryIndex + 1))) return 'ready'

    const next: unknown = resource.json.cursor?.next

    if (typeof next !== 'string' || next === '') return visible ? 'ready' : 'error'

    if (cursors.has(next)) return 'error'

    cursors.add(next)
    query = `cursor=${encodeURIComponent(next)}`
  }

  return 'more'
}
