import { renderRuneMcpRow } from '../../../../entities/mcp/rune'

import type { readMcpCatalog } from '../../../../entities/mcp/catalog'
import type { RuneMcpControls } from '../../../../entities/mcp/rune'

export type RuneMcpPanel = RuneMcpControls & {
  catalog: Resource | undefined
  rows: ReturnType<typeof readMcpCatalog>
  refresh: () => void
}

function renderCatalog(ui: UiLibrary, panel: RuneMcpPanel) {
  const { catalog, rows } = panel

  if (!catalog) return ui.text('The selected server is unavailable.', { color: 'text-weak' })

  if (!rows) {
    if (catalog.status === 'loading') return ui.loader({ label: 'Loading MCP servers' })

    return ui.text(catalog.status === 'error' ? 'Could not load MCP servers.' : 'MCP status is unavailable.', {
      color: 'text-weak',
    })
  }

  if (rows.length === 0) return ui.text('No MCP servers in this workspace.', { color: 'text-weak' })

  return ui.settingsList(
    { w: 'full' },
    rows.map((row) => renderRuneMcpRow(ui, panel, row)),
  )
}

export function renderMcpSection(ui: UiLibrary, panel: RuneMcpPanel) {
  return ui.col({ gap: 8, w: 'full' }, [
    ui.row({ gap: 8, align: 'center' }, [
      ui.text('MCP', { weight: 'semibold', color: 'text-strong' }),
      ui.spacer(),
      ui.button({
        key: 'refresh-mcp',
        text: 'Refresh MCP',
        disabled: !panel.catalog || panel.catalog.status === 'loading',
        onPress: panel.refresh,
      }),
    ]),
    panel.catalog?.status === 'error' && panel.rows
      ? ui.text('Could not refresh MCP servers.', { color: 'text-weak' })
      : null,
    renderCatalog(ui, panel),
  ])
}
