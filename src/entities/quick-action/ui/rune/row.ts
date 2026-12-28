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

  if (prefix || action.disabled)
    return ui.settingsRow({ id: `${prefix}${action.id}`, title: action.label, description: action.disabled }, control)

  return ui.row({ w: 'full', gap: 8, align: 'center' }, [
    ui.text(action.label, { grow: 1, minW: 0, shrink: true }),
    control,
  ])
}
