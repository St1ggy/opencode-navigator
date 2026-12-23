import { mcpToggleAction } from '../../../entities/mcp/model'
import {
  QUICK_ACTIONS,
  type QuickActionId,
  orderQuickActionIds,
  quickActionRequiresSession,
} from '../../../entities/quick-action/model'

import type { McpItem as TuiSidebarMcpItem } from '../../../entities/mcp/model'
import type { SkillInfo } from '../../../entities/skill/model'
import type { SubagentViewItem } from '../../../entities/subagent/model'
import type { SidebarSection } from '../../../shared/config'
import type { SearchEntry, SearchGroup } from './ranking'

export { SEARCH_GROUPS, searchResults } from './ranking'
export type { SearchGroup } from './ranking'
export const SEARCH_SECTIONS: Record<SearchGroup, SidebarSection> = {
  Skills: 'skills',
  Subagents: 'subagents',
  MCP: 'mcp',
  Actions: 'quick_actions',
}
export type SearchResult = SearchEntry &
  (
    | { group: 'Skills'; skill: SkillInfo }
    | { group: 'Subagents'; sessionID: string }
    | { group: 'MCP'; server: string; connected?: boolean; pending?: boolean }
    | { group: 'Actions'; command: QuickActionId }
  )

export function buildSearchCandidates(input: {
  skills: readonly SkillInfo[]
  subagents: readonly SubagentViewItem[]
  mcp: readonly TuiSidebarMcpItem[]
  actionOrder: readonly QuickActionId[]
  favoriteQuickActions?: ReadonlySet<QuickActionId>
  favoriteSkills: ReadonlySet<string>
  skillGroups?: Readonly<Record<string, string>>
  recentSkills: readonly string[]
  favoriteMcp: ReadonlySet<string>
  mcpGroups?: Readonly<Record<string, string>>
  hasSession: boolean
  mcpBusy: boolean
  mcpPending?: (name: string) => boolean
  actionDisabledReason?: (action: (typeof QUICK_ACTIONS)[number]) => string | undefined
  actionLabel?: (action: (typeof QUICK_ACTIONS)[number]) => string
  mcpErrorMode?: 'inline' | 'details'
}): SearchResult[] {
  const recent = new Map(input.recentSkills.map((location, index) => [location, index]))
  const skills = [...input.skills].sort(
    (a, b) =>
      Number(input.favoriteSkills.has(b.location)) - Number(input.favoriteSkills.has(a.location)) ||
      (recent.get(a.location) ?? Infinity) - (recent.get(b.location) ?? Infinity) ||
      a.name.localeCompare(b.name),
  )
  const mcp = [...input.mcp].sort(
    (a, b) =>
      Number(input.favoriteMcp.has(b.name)) - Number(input.favoriteMcp.has(a.name)) || a.name.localeCompare(b.name),
  )
  const results: SearchResult[] = [
    ...skills.map((skill): SearchResult => ({
      id: `skill:${skill.location || skill.name}`,
      group: 'Skills',
      title: skill.name,
      description: [input.skillGroups?.[skill.location], skill.description?.trim() || skill.location]
        .filter(Boolean)
        .join(' · '),
      keywords: `${skill.location} ${input.skillGroups?.[skill.location] ?? ''}`,
      skill,
    })),
    ...input.subagents.map((item): SearchResult => ({
      id: `subagent:${item.session.id}`,
      group: 'Subagents',
      title: item.session.title,
      description: [item.run?.outcome ?? item.status.type, item.run?.errorMessage].filter(Boolean).join(' · '),
      keywords: item.session.id,
      sessionID: item.session.id,
    })),
    ...mcp.map((item): SearchResult => ({
      id: `mcp:${item.name}`,
      group: 'MCP',
      title: item.name,
      description: [
        input.mcpGroups?.[item.name],
        item.status !== 'pending' && (mcpToggleAction(item.status) === 'disconnect' ? 'Disconnect' : 'Connect'),
        item.status === 'pending' ? undefined : item.status,
        input.mcpErrorMode === 'details' ? undefined : item.error,
      ]
        .filter(Boolean)
        .join(' · '),
      keywords: input.mcpGroups?.[item.name],
      disabled: input.mcpBusy || !mcpToggleAction(item.status) ? 'MCP operation in progress' : undefined,
      server: item.name,
      connected: item.status === 'connected',
      pending: item.status === 'pending' || input.mcpPending?.(item.name) === true,
      ...(input.mcpErrorMode === 'details' &&
        item.error && {
          information: { title: `MCP · ${item.name}`, body: `Status: ${item.status}\n\n${item.error}` },
        }),
    })),
    ...orderQuickActionIds(input.actionOrder, input.favoriteQuickActions ?? new Set()).flatMap((id): SearchResult[] => {
      const action = QUICK_ACTIONS.find((item) => item.command === id)

      return action
        ? [
            {
              id: `action:${id}`,
              group: 'Actions',
              title: input.actionLabel?.(action) ?? action.label,
              description: id,
              command: id,
              disabled:
                input.actionDisabledReason?.(action) ??
                (quickActionRequiresSession(action.command) && !input.hasSession
                  ? 'Requires an open session'
                  : undefined),
            },
          ]
        : []
    }),
  ]

  return [...new Map(results.map((item) => [item.id, item])).values()]
}
