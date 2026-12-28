import { buildMcpGroupedView, renderRuneMcpRow } from '../../../../entities/mcp/rune'
import { matchesFilter } from '../../../../shared/lib/text-filter'
import { renderRuneBookmarkedRow } from '../../../../shared/ui/rune'

import { renderRuneCatalogOverflow } from './catalog-list'
import { catalogBuckets } from './catalog-preferences'
import { renderRuneMcpGroup } from './mcp-group'
import { renderRuneSectionFilter } from './section-filter'

import type { readMcpCatalog } from '../../../../entities/mcp/catalog'
import type { RuneMcpControls } from '../../../../entities/mcp/rune'
import type { RuneCatalogPreferences } from './catalog-preferences'
import type { RuneMcpGroups } from './mcp-group'
import type { RuneSectionContent } from './section'

export type RuneMcpPanel = RuneMcpControls & {
  catalog: Resource | undefined
  rows: ReturnType<typeof readMcpCatalog>
  refresh: () => void
}

function renderCatalog(
  ui: UiLibrary,
  panel: RuneMcpPanel,
  query: string,
  preferences: RuneCatalogPreferences,
  groups: RuneMcpGroups,
) {
  const { catalog, rows } = panel

  if (!catalog) return ui.text('The selected server is unavailable.', { color: 'text-weak' })

  if (!rows) {
    if (catalog.status === 'loading') return ui.loader({ label: 'Loading MCP servers' })

    return ui.text(catalog.status === 'error' ? 'Could not load MCP servers.' : 'MCP status is unavailable.', {
      color: 'text-weak',
    })
  }

  if (rows.length === 0) return ui.text('No MCP servers in this workspace.', { color: 'text-weak' })

  const ordered = buildMcpGroupedView(rows, preferences.mcp, preferences.mcpGroups)
  const matches = ordered.filter((item) => matchesFilter(query, item.name, item.bucket, item.assignedGroup))
  const view = preferences.list('mcp', matches, query)

  if (matches.length === 0) return ui.text('No matching MCP servers.', { color: 'text-weak' })

  const buckets = catalogBuckets(ordered)
  const visible = [...catalogBuckets(view.rows)].map(([group, visibleMembers]) => {
    const members = buckets.get(group) ?? []
    const visibleRows = visibleMembers.map((row) =>
      renderRuneBookmarkedRow(
        ui,
        { key: row.name, title: row.name, bookmark: preferences.bookmark({ kind: 'mcp', key: row.name }) },
        renderRuneMcpRow(ui, panel, row),
      ),
    )

    return renderRuneMcpGroup(ui, group, members.length, groups(group, members), visibleRows)
  })

  return ui.col({ w: 'full', gap: 10 }, [...visible, renderRuneCatalogOverflow(ui, 'mcp', view)])
}

export function renderMcpSection(
  ui: UiLibrary,
  panel: RuneMcpPanel,
  editor: Editor,
  presets: () => void,
  preferences: RuneCatalogPreferences,
  groups: RuneMcpGroups,
  presetName?: string,
  activity?: () => UiNode,
): RuneSectionContent {
  return {
    count: panel.rows?.length,
    actions: [
      ui.button({
        key: 'navigator-mcp-presets',
        label: 'MCP presets',
        text: presetName && presetName.length > 16 ? `${presetName.slice(0, 15)}…` : (presetName ?? 'Preset'),
        help: presetName,
        size: 'small',
        onPress: presets,
      }),
      ui.iconButton({
        key: 'refresh-mcp',
        icon: 'refresh',
        size: 'small',
        label: 'Refresh MCP',
        help: 'Refresh MCP',
        disabled: !panel.catalog || panel.catalog.status === 'loading',
        onPress: panel.refresh,
      }),
    ],
    body: () => [
      renderRuneSectionFilter(ui, editor, 'mcp-query', 'Filter MCP', 'Filter servers and groups'),
      panel.catalog?.status === 'error' && panel.rows
        ? ui.text('Could not refresh MCP servers.', { color: 'text-weak' })
        : null,
      renderCatalog(ui, panel, editor.Text(), preferences, groups),
    ],
    // Execute history has its own lifecycle, independent of catalog loading.
    nested: activity
      ? () => ui.col({ key: 'mcp-code-mode', w: 'full', gap: 5, pt: 6 }, [ui.divider(), activity()])
      : undefined,
  }
}
