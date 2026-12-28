import type { SectionItemLimits } from '../../../../shared/config'

type CatalogSection = 'mcp' | 'skills' | 'quick_actions' | 'todo' | 'subagents'

export function createRuneCatalogLists(changed: () => void) {
  const views = new Map<CatalogSection, { query: string; limit: number; expanded: boolean }>()

  return {
    reset() {
      views.clear()
    },
    scope(limits: SectionItemLimits) {
      return function view<Item>(section: CatalogSection, items: readonly Item[], query: string) {
        const limit = limits[section] ?? 0
        const previous = views.get(section)
        const canExpand = limit > 0 && items.length > limit
        const expanded = Boolean(
          canExpand && previous?.query === query && previous.limit === limit && previous.expanded,
        )
        const state = { query, limit, expanded }

        views.set(section, state)

        return {
          rows: !canExpand || expanded ? items : items.slice(0, limit),
          hidden: canExpand ? items.length - limit : 0,
          expanded,
          toggle() {
            if (!canExpand || views.get(section) !== state) return

            state.expanded = !expanded
            changed()
          },
        }
      }
    },
  }
}

export type RuneCatalogList = ReturnType<ReturnType<typeof createRuneCatalogLists>['scope']>

export function renderRuneCatalogOverflow(ui: UiLibrary, section: CatalogSection, view: ReturnType<RuneCatalogList>) {
  if (view.hidden === 0) return null

  return ui.button({
    key: `${section}-show-more`,
    size: 'small',
    variant: 'ghost-muted',
    text: view.expanded ? 'Show less' : `Show ${view.hidden} more`,
    onPress: view.toggle,
  })
}
