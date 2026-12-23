export function renderRuneSettings(ui: UiLibrary, version: string, openProject: () => void) {
  return ui.settingsList({ w: 'full' }, [
    ui.settingsRow(
      { id: 'version', title: 'Version', description: 'Experimental Navigator for Rune Desktop' },
      ui.text(version, { color: 'text-weak' }),
    ),
    ui.settingsRow(
      { id: 'project', title: 'Project', description: 'Documentation, changelog, and issues' },
      ui.button({ key: 'navigator-project', text: 'Open on GitHub', onPress: openProject }),
    ),
  ])
}
