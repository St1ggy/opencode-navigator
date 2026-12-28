import { renderRuneCodeMode } from '../../../../features/code-mode/rune'
import { renderRuneLimits } from '../../../../features/provider-limits/rune'
import { SECTION_DEFINITIONS } from '../../../../shared/config'

import { loadingBody } from './loading-body'
import { renderMcpSection } from './mcp-section'
import { renderQuickActionsSection } from './quick-actions-section'
import { renderRuneSection } from './section'
import { sectionViewport } from './section-viewport'
import { sessionHeader } from './session-header'
import { renderSkillsSection } from './skills-section'
import { renderSubagentsSection } from './subagents-section'
import { renderTodoSection } from './todo-section'

import type { RuneQuickAction } from '../../../../entities/quick-action/rune'
import type { RuneCodeMode } from '../../../../features/code-mode/rune'
import type { RuneLimitsPanel } from '../../../../features/provider-limits/rune'
import type { PluginSettings } from '../../../../shared/config'
import type { RuneCatalogPreferences } from './catalog-preferences'
import type { RuneMcpGroups } from './mcp-group'
import type { RuneMcpPanel } from './mcp-section'
import type { RuneSectionContent, RuneSectionLayout, RuneSidebarSection } from './section'
import type { RuneSkillsPanel } from './skills-section'
import type { RuneSubagentsPanel } from './subagents-section'
import type { RuneTodoPanel } from './todo-section'

export function renderSessionPanel(
  ui: UiLibrary,
  title: string,
  panel: {
    scroll: { restore: number; record(y: number): void }
    limits: RuneLimitsPanel
    mcp: RuneMcpPanel
    todo: RuneTodoPanel
    subagents: RuneSubagentsPanel
    skills: RuneSkillsPanel
    toolbar?: UiNode | null
    codeMode: () => RuneCodeMode
    codeModePlacement: PluginSettings['codeModePlacement']
    actions: readonly RuneQuickAction[]
    filters: Readonly<Record<'skills' | 'mcp' | 'subagents' | 'quick_actions', Editor>>
    layout: RuneSectionLayout
    startup: (id: RuneSidebarSection, loading: boolean) => boolean
    search: () => void
    settings: () => void
    layoutPresets: () => void
    mcpPresets: () => void
    mcpPresetName?: string
    catalog: RuneCatalogPreferences
    mcpGroups: RuneMcpGroups
    float?: () => void
  },
) {
  const nestedActivity = panel.codeModePlacement === 'mcp'

  function initial(
    id: RuneSidebarSection,
    label: string,
    content: RuneSectionContent,
    loading: boolean,
    editor?: Editor,
  ) {
    const setup = id === 'todo' && panel.todo.configured === false && Boolean(panel.todo.setup)

    return panel.startup(id, loading) ? { ...content, body: () => loadingBody(ui, id, label, editor, setup) } : content
  }
  const codeMode = () => {
    const activity = panel.codeMode()

    return initial(
      'code_mode',
      'Code Mode',
      renderRuneCodeMode(ui, activity),
      activity.status === 'loading' && activity.runs.length === 0,
    )
  }
  const contents = {
    limits: () =>
      initial(
        'limits',
        'Limits',
        renderRuneLimits(ui, panel.limits),
        panel.limits.status === 'loading' && !panel.limits.snapshot,
      ),
    todo: () =>
      initial(
        'todo',
        'Todo',
        renderTodoSection(ui, panel.todo, panel.catalog.list),
        panel.todo.state.status === 'loading' && !panel.todo.state.todos,
        panel.todo.editor,
      ),
    subagents: () =>
      initial(
        'subagents',
        'Subagents',
        renderSubagentsSection(ui, panel.subagents, panel.filters.subagents, panel.catalog.list),
        panel.subagents.status === 'loading' && panel.subagents.rows.length === 0,
        panel.filters.subagents,
      ),
    skills: () =>
      initial(
        'skills',
        'Skills',
        renderSkillsSection(ui, panel.skills, panel.filters.skills, panel.catalog),
        panel.skills.status === 'loading' && !panel.skills.skills,
        panel.filters.skills,
      ),
    quick_actions: () => renderQuickActionsSection(ui, panel.actions, panel.filters.quick_actions, panel.catalog),
    mcp: () =>
      initial(
        'mcp',
        'MCP',
        renderMcpSection(
          ui,
          panel.mcp,
          panel.filters.mcp,
          panel.mcpPresets,
          panel.catalog,
          panel.mcpGroups,
          panel.mcpPresetName,
          nestedActivity && panel.layout.sections.code_mode
            ? () => renderRuneSection(ui, 'code_mode', 'Code Mode', panel.layout, codeMode())
            : undefined,
        ),
        panel.mcp.catalog?.status === 'loading' && !panel.mcp.rows,
        panel.filters.mcp,
      ),
    code_mode: codeMode,
  } satisfies Record<RuneSidebarSection, () => RuneSectionContent>

  return ui.col({ h: 'full', w: 'full' }, [
    ...sessionHeader(ui, title, panel),
    panel.toolbar ?? null,
    ui.divider(),
    sectionViewport(
      ui,
      panel.scroll,
      panel.layout.order
        .filter(
          (name): name is RuneSidebarSection =>
            name !== 'lsp' && panel.layout.sections[name] && (name !== 'code_mode' || !nestedActivity),
        )
        .map((name, index) => {
          const label = SECTION_DEFINITIONS.find((section) => section.name === name)?.label ?? name

          return ui.col({ key: name, gap: 5, w: 'full', shrink: false }, [
            index > 0 ? ui.divider() : null,
            renderRuneSection(ui, name, label, panel.layout, contents[name]()),
          ])
        }),
    ),
  ])
}
