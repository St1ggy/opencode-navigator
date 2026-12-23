import { executeDuration, executeReferenceLabel, executeReferenceView, executeRunTime } from '../../activity'

import type { ExecuteRun } from '../../activity'

export type RuneCodeMode = {
  status: ResourceStatus | 'more' | 'unavailable'
  runs: readonly ExecuteRun[]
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

  if (panel.runs.length > 0)
    return ui.settingsList(
      { w: 'full' },
      panel.runs.map((run) => renderRun(ui, run, panel.open)),
    )

  if (panel.status === 'ready') return ui.text('No Execute activity in the active history.', { color: 'text-weak' })

  return panel.status === 'more' ? ui.text('No Execute activity in these pages.', { color: 'text-weak' }) : null
}

export function renderRuneCodeMode(ui: UiLibrary, panel: RuneCodeMode) {
  return ui.col({ gap: 8, w: 'full' }, [
    ui.row({ gap: 6, align: 'center' }, [
      ui.text('Code Mode', { weight: 'semibold', color: 'text-strong' }),
      ui.spacer(),
      ui.button({
        key: 'execute-refresh',
        text: 'Refresh',
        label: 'Refresh Code Mode',
        disabled: panel.status === 'loading' || panel.status === 'unavailable',
        onPress: panel.refresh,
      }),
    ]),
    renderRuns(ui, panel),
    panel.status === 'loading' ? ui.loader({ label: 'Loading Execute activity' }) : null,
    panel.status === 'more'
      ? ui.button({ key: 'execute-older', text: 'Load older activity', onPress: panel.more })
      : null,
  ])
}
