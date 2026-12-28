type HeaderActions = {
  search(): void
  float?: () => void
  settings(): void
  layoutPresets(): void
}

export function sessionHeader(ui: UiLibrary, title: string, panel: HeaderActions) {
  const action = (key: string, icon: BuiltinIconName, label: string, onPress: () => void) =>
    ui.iconButton({ key, icon, label, help: label, onPress })

  return [
    ui.text(title, {
      key: 'navigator-session-title',
      weight: 'semibold',
      color: 'text-strong',
      px: 12,
      pt: 12,
      wrap: true,
      maxLines: 2,
      help: title,
    }),
    ui.row({ role: 'group', label: 'Navigator actions', px: 12, py: 4, gap: 4 }, [
      action('navigator-search', 'magnifying-glass', 'Search Everything', panel.search),
      panel.float ? action('navigator-float', 'expand', 'Float Navigator', panel.float) : null,
      action('navigator-settings', 'sliders', 'Navigator Settings', panel.settings),
      action('navigator-layout-presets', 'layout-right', 'Layout presets', panel.layoutPresets),
    ]),
  ]
}
