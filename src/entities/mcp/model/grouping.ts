import { mcpToggleAction } from './status'

import type { McpServerGroups } from '../../../shared/config'
import type { McpItem as TuiSidebarMcpItem } from './source'

export type GroupedMcpItem = TuiSidebarMcpItem & { bucket: string; assignedGroup?: string }
const ranks = new Map([
  ['Favorites', 0],
  ['Ungrouped', 2],
])

export function mcpGroupToggleAction(items: readonly TuiSidebarMcpItem[]) {
  if (items.some((item) => mcpToggleAction(item.status) === 'connect')) return 'connect'

  return items.some((item) => mcpToggleAction(item.status) === 'disconnect') ? 'disconnect' : undefined
}

export function mcpGroupStatus(items: readonly TuiSidebarMcpItem[], busy = false) {
  if (busy || items.some((item) => item.status === 'pending')) return 'pending'

  if (items.length > 0 && items.every((item) => item.status === 'connected')) return 'connected'

  return items.find((item) => item.status !== 'connected' && item.status !== 'disabled')?.status ?? 'disabled'
}

export function buildMcpGroupedView<Item extends { name: string }>(
  items: readonly Item[],
  favorites: ReadonlySet<string>,
  assignments: McpServerGroups,
) {
  return items
    .map((item) => {
      const assignedGroup = Object.hasOwn(assignments, item.name) ? assignments[item.name] : undefined

      return { ...item, assignedGroup, bucket: favorites.has(item.name) ? 'Favorites' : (assignedGroup ?? 'Ungrouped') }
    })
    .sort((left, right) => {
      const leftRank = ranks.get(left.bucket) ?? 1
      const rightRank = ranks.get(right.bucket) ?? 1

      return leftRank - rightRank || left.bucket.localeCompare(right.bucket) || left.name.localeCompare(right.name)
    })
}
