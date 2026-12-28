import type { QuickActionId } from '../../../../shared/config'
import type { RuneBookmarkControl } from '../../../../shared/ui/rune'
import type { RuneCatalogList } from './catalog-list'

export type RuneCatalogPreferences = {
  skills: ReadonlySet<string>
  skillGroups: Readonly<Record<string, string>>
  recentSkills: ReadonlyMap<string, number>
  mcp: ReadonlySet<string>
  mcpGroups: Readonly<Record<string, string>>
  list: RuneCatalogList
  bookmark(
    key: { kind: 'skill' | 'mcp'; key: string } | { kind: 'action'; key: QuickActionId },
  ): RuneBookmarkControl | undefined
}

export function catalogBuckets<Item extends { bucket: string }>(items: readonly Item[]) {
  const groups = new Map<string, Item[]>()

  for (const item of items) {
    const group = groups.get(item.bucket)

    if (group) group.push(item)
    else groups.set(item.bucket, [item])
  }

  return groups
}
