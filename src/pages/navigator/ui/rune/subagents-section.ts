import { buildSubagentView, countSubagentView, filterSubagentView } from '../../../../entities/subagent/snapshot'

import { renderRuneCatalogOverflow } from './catalog-list'
import { renderRuneSectionFilter } from './section-filter'
import { renderRuneSubagentRow } from './subagent-row'

import type { RuneCatalogList } from './catalog-list'
import type { RuneSubagentItem } from './subagent-row'

const modes = ['active', 'recent', 'errors'] as const
const labels = { active: 'Active', recent: 'Recent', errors: 'Errors' } as const

export type RuneSubagentMode = (typeof modes)[number]

export type RuneSubagentsPanel = {
  status: ResourceStatus | 'unavailable'
  rows: RuneSubagentItem[]
  activityError?: boolean
  mode: RuneSubagentMode
  now: number
  setMode: (mode: RuneSubagentMode) => void
  refresh: () => void
  open: (id: string) => void
}

function renderRows(ui: UiLibrary, panel: RuneSubagentsPanel, query: string, list: RuneCatalogList) {
  if (panel.status === 'unavailable') return ui.text('The selected server is unavailable.', { color: 'text-weak' })

  if (panel.rows.length === 0) {
    if (panel.status === 'loading') return ui.loader({ label: 'Loading Subagents' })

    if (panel.status === 'error') return ui.text('Could not discover Subagents.', { color: 'text-weak' })

    return ui.text('No direct Subagents for this session.', { color: 'text-weak' })
  }

  const live = panel.rows.filter((item) => item.status.type !== 'idle')
  const recent = panel.rows.filter((item) => item.status.type === 'idle')
  const sorted = buildSubagentView(live, recent)
  const limited = [
    ...sorted.filter((item) => item.group === 'Active'),
    ...sorted.filter((item) => item.group === 'Recent').slice(0, 10),
  ]
  const counts = countSubagentView(limited, query)
  const selected = counts[panel.mode] > 0 ? panel.mode : (modes.find((mode) => counts[mode] > 0) ?? 'recent')
  const matches = filterSubagentView(limited, selected, query)
  const items = modes
    .filter((mode) => mode !== 'errors' || counts.errors > 0)
    .map((id) => ({
      id,
      label: labels[id],
      badge: String(counts[id]),
      disabled: counts[id] === 0,
    }))
  const tabs =
    typeof ui.tabs === 'function'
      ? ui.tabs({
          key: 'subagents-tabs',
          label: 'Subagent filters',
          size: 'small',
          value: selected,
          items,
          onChange: ({ value }) => {
            const item = items.find(({ id, disabled }) => id === value && !disabled)

            if (item) panel.setMode(item.id)
          },
        })
      : ui.row(
          { gap: 4, label: 'Subagent filters' },
          items.map(({ id, label, badge, disabled }) =>
            ui.button({
              key: id,
              text: `${label} (${badge})`,
              pressed: id === selected,
              size: 'small',
              disabled,
              onPress: () => panel.setMode(id),
            }),
          ),
        )
  const view = list('subagents', matches, `${selected}:${query}`)
  const rows = view.rows.map((item) => renderRuneSubagentRow(ui, item, panel.now, panel.open))

  return ui.col({ w: 'full', gap: 5 }, [
    tabs,
    panel.status === 'error' || panel.activityError
      ? ui.text('Could not refresh Subagents. Showing the last known state.', { color: 'text-weak', wrap: true })
      : null,
    rows.length > 0 ? ui.settingsList({ w: 'full' }, rows) : ui.text('No matching Subagents.', { color: 'text-weak' }),
    renderRuneCatalogOverflow(ui, 'subagents', view),
  ])
}

export function renderSubagentsSection(
  ui: UiLibrary,
  panel: RuneSubagentsPanel,
  editor: Editor,
  list: RuneCatalogList,
) {
  return {
    count: panel.status === 'ready' || panel.rows.length > 0 ? panel.rows.length : undefined,
    actions: [
      ui.iconButton({
        key: 'subagents-refresh',
        icon: 'refresh',
        size: 'small',
        label: 'Refresh Subagents',
        help: 'Refresh Subagents',
        disabled: panel.status === 'loading' || panel.status === 'unavailable',
        onPress: panel.refresh,
      }),
    ],
    body: () => [
      renderRuneSectionFilter(ui, editor, 'subagents-query', 'Filter Subagents', 'Filter subagents'),
      renderRows(ui, panel, editor.Text(), list),
    ],
  }
}
