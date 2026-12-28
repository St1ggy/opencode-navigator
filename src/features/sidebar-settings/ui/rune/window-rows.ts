import type { SettingsSession } from './settings-rows'

export function windowRows(ui: UiLibrary, placement: SettingsSession['placement']) {
  const text = placement.active ? 'Dock' : 'Float'

  return [
    ui.settingsRow(
      {
        id: 'window-placement',
        title: 'Navigator placement',
        description: placement.canFloat
          ? 'Switch between the panel and an in-app mini-window.'
          : 'Use the native panel or narrow drawer in this window.',
      },
      ui.button({
        key: 'settings-placement',
        text,
        label: `${text} Navigator`,
        disabled: !placement.canFloat,
        onPress: placement.change,
      }),
    ),
    ui.settingsRow(
      { id: 'window-reset', title: 'Mini-window position and size' },
      ui.button({ key: 'settings-reset-window', text: 'Reset', label: 'Reset mini-window', onPress: placement.reset }),
    ),
  ]
}
