import { executeDuration, executeReferenceLabel, executeReferenceView, executeRunTime } from '../../activity'

import type { ExecuteRun, executeActivity } from '../../activity'

export type RuneCodeMode = {
  status: ResourceStatus | 'more' | 'unavailable'
  runs: readonly ExecuteRun[]
  activity: ReturnType<typeof executeActivity>
  select(value: 'active' | 'recent'): void
  toggleAll(): void
  refresh(): void
  more(): void
  open(runID: string): void
}

function renderRun(ui: UiLibrary, run: ExecuteRun, open: RuneCodeMode['open']) {
  const refs = executeReferenceLabel(run.input)
  const { caption, visible } = executeReferenceView(refs, 3)
  const references = visible.map(({ namespace, method }) => (namespace ? `${namespace} → ${method}` : method))
  const title = references.join(' · ') || 'MCP / method not identified'
  const details = ui.button({
    key: `execute-details-${run.id}`,
    text: 'Details',
    label: `Execute details: ${title}`,
    onPress: () => open(run.id),
  })

  return ui.settingsRow(
    {
      id: run.id,
      title,
      description: `${run.status} · ${executeDuration(run, Date.now())} · ${executeRunTime(run)}\n${caption}`,
    },
    details,
  )
}

function renderRuns(ui: UiLibrary, panel: RuneCodeMode) {
  if (panel.status === 'unavailable') return ui.text('The selected server is unavailable.', { color: 'text-weak' })

  if (panel.status === 'error') return ui.text('Could not read Execute activity.', { color: 'text-weak' })

  if (panel.activity.visible.length > 0)
    return ui.settingsList(
      { w: 'full' },
      panel.activity.visible.map((run) => renderRun(ui, run, panel.open)),
    )

  if (panel.status === 'ready' || panel.runs.length > 0)
    return ui.text('No observed Execute runs in this view.', { color: 'text-weak' })

  return panel.status === 'more' ? ui.text('No Execute activity in these pages.', { color: 'text-weak' }) : null
}

export function renderRuneCodeMode(ui: UiLibrary, panel: RuneCodeMode) {
  const { tab, counts, expanded, extra } = panel.activity

  return {
    actions: [
      ui.iconButton({
        key: 'execute-refresh',
        icon: 'refresh',
        size: 'small',
        label: 'Refresh Code Mode',
        help: 'Refresh Code Mode',
        disabled: panel.status === 'loading' || panel.status === 'unavailable',
        onPress: panel.refresh,
      }),
    ],
    body: () => [
      ui.tabs({
        key: 'execute-tabs',
        label: 'Code Mode activity',
        size: 'small',
        value: `execute-${tab}`,
        items: [
          { id: 'execute-active', label: 'Active', badge: String(counts.active) },
          { id: 'execute-recent', label: 'Recent', badge: String(counts.recent) },
        ],
        onChange: ({ value }) => {
          if (value === 'execute-active') panel.select('active')
          else if (value === 'execute-recent') panel.select('recent')
        },
      }),
      renderRuns(ui, panel),
      extra > 0
        ? ui.button({
            key: 'execute-all',
            text: expanded ? 'Show less' : `Show ${extra} more…`,
            onPress: panel.toggleAll,
          })
        : null,
      panel.status === 'loading' ? ui.loader({ label: 'Loading Execute activity' }) : null,
      panel.status === 'more'
        ? ui.button({ key: 'execute-older', text: 'Load older activity', onPress: panel.more })
        : null,
    ],
  }
}
