export type RuneSubagentsPanel = {
  status: ResourceStatus | 'unavailable'
  rows: { id: string; title: string; busy?: boolean }[]
  refresh: () => void
  open: (id: string) => void
}

function renderRows(ui: UiLibrary, panel: RuneSubagentsPanel) {
  if (panel.status === 'loading') return ui.loader({ label: 'Loading Subagents' })

  if (panel.status === 'unavailable') return ui.text('The selected server is unavailable.', { color: 'text-weak' })

  if (panel.status === 'error') return ui.text('Could not discover Subagents.', { color: 'text-weak' })

  if (panel.rows.length === 0) return ui.text('No direct Subagents for this session.', { color: 'text-weak' })

  const rows = panel.rows.map(({ id, title, busy }) => {
    const activity = busy ? 'Running' : 'Idle'

    return ui.settingsRow(
      { id, title, description: busy === undefined ? 'Status unavailable' : activity },
      ui.iconButton({ key: `open-${id}`, icon: 'arrow-right', label: `Open ${title}`, onPress: () => panel.open(id) }),
    )
  })

  return ui.settingsList({ w: 'full' }, rows)
}

export function renderSubagentsSection(ui: UiLibrary, panel: RuneSubagentsPanel) {
  return ui.col({ gap: 8, w: 'full' }, [
    ui.row({ gap: 6, align: 'center' }, [
      ui.text('Subagents', { weight: 'semibold', color: 'text-strong' }),
      ui.spacer(),
      ui.button({
        key: 'subagents-refresh',
        text: 'Refresh',
        label: 'Refresh Subagents',
        disabled: panel.status === 'loading' || panel.status === 'unavailable',
        onPress: panel.refresh,
      }),
    ]),
    renderRows(ui, panel),
  ])
}
