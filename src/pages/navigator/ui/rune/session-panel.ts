import { renderRuneCodeMode } from '../../../../features/code-mode/rune'
import { renderRuneLimits } from '../../../../features/provider-limits/rune'

import { renderMcpSection } from './mcp-section'
import { renderQuickActionsSection } from './quick-actions-section'
import { renderSkillsSection } from './skills-section'
import { renderSubagentsSection } from './subagents-section'
import { renderTodoSection } from './todo-section'

import type { RuneQuickAction } from '../../../../entities/quick-action/rune'
import type { RuneCodeMode } from '../../../../features/code-mode/rune'
import type { RuneLimitsPanel } from '../../../../features/provider-limits/rune'
import type { RuneMcpPanel } from './mcp-section'
import type { RuneSkillsPanel } from './skills-section'
import type { RuneSubagentsPanel } from './subagents-section'
import type { RuneTodoPanel } from './todo-section'

export function renderSessionPanel(
  ui: UiLibrary,
  title: string,
  panel: {
    limits: RuneLimitsPanel
    mcp: RuneMcpPanel
    todo: RuneTodoPanel
    subagents: RuneSubagentsPanel
    skills: RuneSkillsPanel
    codeMode: RuneCodeMode
    actions: readonly RuneQuickAction[]
    search: () => void
    settings: () => void
    float?: () => void
  },
) {
  return ui.col({ scrollY: true, gap: 8, pad: 12, h: 'full', w: 'full' }, [
    ui.text(title, { weight: 'semibold', color: 'text-strong' }),
    ui.row({ justify: 'end' }, [
      panel.float
        ? ui.button({ key: 'navigator-float', text: 'Float', label: 'Float Navigator', onPress: panel.float })
        : null,
      ui.iconButton({
        key: 'navigator-search',
        icon: 'magnifying-glass',
        label: 'Search Everything',
        onPress: panel.search,
      }),
      ui.iconButton({
        key: 'navigator-settings',
        icon: 'settings',
        label: 'Navigator Settings',
        onPress: panel.settings,
      }),
    ]),
    ui.divider(),
    renderRuneLimits(ui, panel.limits),
    ui.divider(),
    renderMcpSection(ui, panel.mcp),
    ui.divider(),
    renderTodoSection(ui, panel.todo),
    ui.divider(),
    renderSubagentsSection(ui, panel.subagents),
    ui.divider(),
    renderSkillsSection(ui, panel.skills),
    ui.divider(),
    renderRuneCodeMode(ui, panel.codeMode),
    ui.divider(),
    renderQuickActionsSection(ui, panel.actions),
  ])
}
