import { renderRuneQuickAction } from '../../../../entities/quick-action/rune'

import type { RuneQuickAction } from '../../../../entities/quick-action/rune'

export function renderQuickActionsSection(ui: UiLibrary, actions: readonly RuneQuickAction[]) {
  const rows = actions.filter((action) => action.run).map((action) => renderRuneQuickAction(ui, action))

  return ui.col({ gap: 8, w: 'full' }, [
    ui.text('Quick Actions', { weight: 'semibold', color: 'text-strong' }),
    ui.settingsList({ w: 'full' }, rows),
  ])
}
