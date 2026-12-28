import { quickActionDraftChange, resolveQuickActionDraft } from '../../features/sidebar-settings/rune'
import { DEFAULT_SECTION_EXPANSION, SIDEBAR_SECTIONS, parseSectionVisibility } from '../../shared/config'

import { runeQuickActionLabel } from './quick-actions'

import type { QuickActionId, SectionItemLimits, SectionLayoutDefault, SidebarSection } from '../../shared/config'
import type { ListSettings } from './ordered-list-settings'

export const actionListSettings: ListSettings<QuickActionId, NonNullable<ReturnType<typeof quickActionDraftChange>>> = {
  prefix: 'quick-action',
  name: 'Quick Actions',
  hint: 'Visibility affects the sidebar. Search Everything keeps all actions, and favorites still appear first.',
  label: runeQuickActionLabel,
  resolve({ global, worktree }, scope) {
    return resolveQuickActionDraft(
      { order: global.actionOrder, visibility: global.actionVisibility },
      scope === 'worktree' ? { order: worktree?.actionOrder, visibility: worktree?.actionVisibility } : undefined,
    )
  },
  difference: quickActionDraftChange,
  change: (scope, expectedScope, change) => ({ kind: 'quick-actions', scope, expectedScope, ...change }),
}

const labels: Record<SidebarSection, string> = {
  limits: 'Limits',
  todo: 'Todo',
  subagents: 'Subagents',
  skills: 'Skills',
  quick_actions: 'Quick Actions',
  lsp: 'LSP',
  mcp: 'MCP',
  code_mode: 'Code Mode',
}

export const sectionListSettings: ListSettings<
  SidebarSection,
  SectionLayoutDefault & { itemLimits?: SectionItemLimits }
> = {
  prefix: 'section',
  name: 'Sections',
  hint: 'Set visibility, initial expansion and row limits. LSP settings apply to TUI only.',
  label: (id) => labels[id],
  resolve({ global, worktree }, scope) {
    const local = scope === 'worktree' ? worktree?.layout : undefined
    const saved = { ...global.itemLimits, ...(scope === 'worktree' && worktree?.itemLimits) }
    const limits: SectionItemLimits = {}

    for (const id of SIDEBAR_SECTIONS) {
      if (id !== 'limits' && id !== 'lsp') limits[id] = saved[id] ?? (id === 'code_mode' ? 5 : 0)
    }

    return {
      order: [...(local?.order ?? global.layout?.order ?? SIDEBAR_SECTIONS)],
      expanded: { ...DEFAULT_SECTION_EXPANSION, ...global.layout?.expanded, ...local?.expanded },
      limits,
      visibility: parseSectionVisibility({ ...global.layout?.sections, ...local?.sections }),
    }
  },
  difference(base, next) {
    const order = next.order.some((id, i) => id !== base.order[i]) ? next.order : undefined
    const sections: SectionLayoutDefault['sections'] = {}
    const expanded: SectionLayoutDefault['expanded'] = {}
    const itemLimits: SectionItemLimits = {}

    for (const id of SIDEBAR_SECTIONS) {
      if (base.visibility[id] !== next.visibility[id]) sections[id] = next.visibility[id]

      if (base.expanded?.[id] !== next.expanded?.[id]) expanded[id] = next.expanded?.[id]

      if (base.limits?.[id] !== next.limits?.[id]) itemLimits[id] = next.limits?.[id]
    }

    const limitsChanged = Object.keys(itemLimits).length > 0

    return order || Object.keys(sections).length > 0 || Object.keys(expanded).length > 0 || limitsChanged
      ? { order, sections, expanded, ...(limitsChanged && { itemLimits }) }
      : undefined
  },
  change(scope, expectedScope, change, saved) {
    const previous = saved?.layout
    const layoutChanged =
      change.order !== undefined || Object.keys(change.sections).length > 0 || Object.keys(change.expanded).length > 0

    return {
      kind: 'sections',
      scope,
      expectedScope,
      ...(change.itemLimits && { itemLimits: change.itemLimits }),
      layout: layoutChanged
        ? {
            sections: { ...previous?.sections, ...change.sections },
            expanded: { ...previous?.expanded, ...change.expanded },
            order: change.order ?? previous?.order,
          }
        : undefined,
    }
  },
}
