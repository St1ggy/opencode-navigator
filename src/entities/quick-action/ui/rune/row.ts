export type RuneQuickAction = { id: string; label: string; disabled?: string; run?: () => void }

export function renderRuneQuickAction(ui: UiLibrary, action: RuneQuickAction, prefix = '', beforeRun?: () => void) {
  const control = ui.button({
    key: `${prefix}${action.id}`,
    text: 'Run',
    label: `Run ${action.label}`,
    disabled: Boolean(action.disabled) || !action.run,
    onPress: () => {
      beforeRun?.()
      action.run?.()
    },
  })

  return ui.settingsRow({ id: `${prefix}${action.id}`, title: action.label, description: action.disabled }, control)
}
