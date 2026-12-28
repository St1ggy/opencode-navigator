import type { SkillGroups } from '../../../shared/config'
import type { SkillInfo } from './types'

export type GroupedSkill = SkillInfo & { bucket: string; assignedGroup?: string }
const BUCKET_RANK: Record<string, number> = { Favorites: 0, Ungrouped: 2 }

export function buildSkillGroupedView<Item extends { name: string; location?: string }>(
  items: readonly Item[],
  favorites: ReadonlySet<string>,
  groups: SkillGroups,
  recent: ReadonlyMap<string, number>,
) {
  return items
    .map((item) => {
      const { location } = item
      const assignedGroup = location && Object.hasOwn(groups, location) ? groups[location] : undefined

      return {
        ...item,
        assignedGroup,
        bucket: location && favorites.has(location) ? 'Favorites' : (assignedGroup ?? 'Ungrouped'),
      }
    })
    .sort((left, right) => {
      const rank = (BUCKET_RANK[left.bucket] ?? 1) - (BUCKET_RANK[right.bucket] ?? 1)

      return (
        rank ||
        left.bucket.localeCompare(right.bucket) ||
        (left.bucket === 'Favorites'
          ? 0
          : (recent.get(left.location ?? '') ?? Infinity) - (recent.get(right.location ?? '') ?? Infinity)) ||
        left.name.localeCompare(right.name)
      )
    })
}
