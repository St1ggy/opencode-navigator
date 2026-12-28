import { renderRuneQuickAction } from '../../../../entities/quick-action/rune'
import { matchesFilter } from '../../../../shared/lib/text-filter'
import { renderRuneBookmarkedRow } from '../../../../shared/ui/rune'

import { renderRuneCatalogOverflow } from './catalog-list'
import { renderRuneSectionFilter } from './section-filter'

import type { RuneQuickAction } from '../../../../entities/quick-action/rune'
import type { RuneCatalogPreferences } from './catalog-preferences'

export function renderQuickActionsSection(
  ui: UiLibrary,
  actions: readonly RuneQuickAction[],
  editor: Editor,
  preferences: RuneCatalogPreferences,
) {
  return {
    count: actions.length,
    body: () => {
      const query = editor.Text()
      const matches = actions.filter((action) => matchesFilter(query, action.label, action.id))
      const view = preferences.list('quick_actions', matches, query)
      const groups = new Map<boolean, UiNode[]>()

      for (const action of view.rows) {
        const bookmark = preferences.bookmark({ kind: 'action', key: action.id })
        const active = bookmark?.active ?? false
        const rows = groups.get(active) ?? []

        rows.push(
          renderRuneBookmarkedRow(
            ui,
            { key: action.id, title: action.label, bookmark, align: 'center' },
            renderRuneQuickAction(ui, action),
          ),
        )
        groups.set(active, rows)
      }

      return [
        renderRuneSectionFilter(ui, editor, 'quick-actions-query', 'Filter Quick Actions', 'Filter actions'),
        matches.length > 0
          ? ui.col(
              { w: 'full', gap: 10 },
              [...groups].map(([favorite, rows]) => ui.col({ key: String(favorite), w: 'full', gap: 2 }, rows)),
            )
          : ui.text('No matching Quick Actions.', { color: 'text-weak' }),
        renderRuneCatalogOverflow(ui, 'quick_actions', view),
      ]
    },
  }
}
