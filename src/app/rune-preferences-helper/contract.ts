import type { ToolbarPin } from '../../entities/preferences/toolbar'
import type {
  DesiredMcpStates,
  LayoutPresets,
  McpPresets,
  McpServerGroups,
  PluginSettings,
  QuickActionId,
  QuickActionVisibility,
  SectionItemLimits,
  SectionLayoutDefault,
  SkillGroups,
} from '../../shared/config'

export type RunePresetScope = {
  toolbarOverflow?: PluginSettings['toolbarOverflow']
  layout?: SectionLayoutDefault
  persistMcp?: boolean
  limitsRefreshMinutes?: number
  states?: DesiredMcpStates
  revision?: string
  actionOrder?: QuickActionId[]
  actionVisibility?: QuickActionVisibility
  itemLimits?: SectionItemLimits
  codeModePlacement?: PluginSettings['codeModePlacement']
}

export type RunePresetCatalog = {
  layouts: LayoutPresets
  mcp: McpPresets
  links: Record<string, string>
}

export type RunePresetSnapshot = RunePresetCatalog & {
  global: RunePresetScope
  worktree?: RunePresetScope
  restoreMcp?: DesiredMcpStates
  catalog: {
    pins?: ToolbarPin[]
    trustedSkills?: string[]
    skills: string[]
    skillGroups: SkillGroups
    recentSkills: string[]
    mcp: string[]
    mcpGroups: McpServerGroups
    actions: QuickActionId[]
  }
}

export type RuneGroupedItem = { kind: 'skill' | 'mcp'; key: string }
export type RuneBookmark = RuneGroupedItem | { kind: 'action'; key: QuickActionId }

export type RunePresetChange =
  | { kind: 'restore'; area: 'layout' | 'behavior' | 'mcp'; scope: string; expectedScope: string }
  | { kind: 'clear-trust'; expected: string }
  | { kind: 'toolbar'; expected: string; pins: ToolbarPin[] }
  | { kind: 'toolbar-overflow'; expectedScope: string; scope: string; value: 'menu' | 'wrap' }
  | { kind: 'skill-trust'; location: string; skipped: boolean }
  | {
      kind: 'sections'
      scope: string
      expectedScope: string
      layout?: SectionLayoutDefault
      itemLimits?: SectionItemLimits
    }
  | { kind: 'limits-refresh'; scope: string; expectedScope: string; value: number }
  | { kind: 'remember-mcp'; scope: string; expectedScope: string; value: boolean }
  | { kind: 'layout'; name: string; layout?: SectionLayoutDefault; previousName?: string }
  | { kind: 'mcp'; operation: 'save' | 'update'; name: string; states: DesiredMcpStates }
  | { kind: 'mcp'; operation: 'rename'; name: string; previousName: string }
  | { kind: 'mcp'; operation: 'delete'; name: string }
  | { kind: 'link'; layout: string; mcp?: string }
  | { kind: 'connection-states'; scope: string; states: DesiredMcpStates; expectedScope?: string }
  | { kind: 'portable'; scope: string; source: string; expectedScope: string }
  | { kind: 'bookmark'; item: RuneBookmark; favorite: boolean }
  | { kind: 'group'; item: RuneGroupedItem; group?: string }
  | { kind: 'recent-skill'; location: string }
  | { kind: 'code-mode-placement'; scope: string; expectedScope: string; value: PluginSettings['codeModePlacement'] }
  | {
      kind: 'quick-actions'
      scope: string
      expectedScope: string
      order?: QuickActionId[]
      visibility: QuickActionVisibility
    }

export type RuneCodexTarget = {
  providerID: string
  modelID: string
  sessionID: string
  connectionID: string
  hostAccount?: string
}

export type RuneCodexRequest = {
  operation: 'codex'
  target: RuneCodexTarget
  action: 'read' | 'discover' | 'link' | 'review' | 'consume'
  creditID?: string
  pendingKey?: string
  accountID?: string
  previous?: string
}

export type RunePreferencesRequest =
  | RuneCodexRequest
  | { operation: 'startup' }
  | { operation: 'read'; scope?: string }
  | { operation: 'change'; change: RunePresetChange; expectedPresets?: string }
