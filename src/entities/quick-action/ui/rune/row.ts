import type { QuickActionId } from '../../../../shared/config'

export type RuneQuickAction = { id: QuickActionId; label: string; disabled?: string; run?: () => void }

export function renderRuneQuickAction(ui: UiLibrary, action: RuneQuickAction, prefix = '') {
  const control = ui.button({
    key: `${prefix}${action.id}`,
    text: 'Run',
    label: `Run ${action.label}`,
    disabled: Boolean(action.disabled) || !action.run,
    onPress: action.run,
  })

  return ui.settingsRow({ id: `${prefix}${action.id}`, title: action.label, description: action.disabled }, control)
}
