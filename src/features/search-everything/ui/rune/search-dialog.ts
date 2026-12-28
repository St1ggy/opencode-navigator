import { renderRuneBookmark } from '../../../../shared/ui/rune'
import { SEARCH_GROUPS } from '../../model/ranking'

import type { RuneBookmarkControl, RuneScrollViews } from '../../../../shared/ui/rune'
import type { SearchEntry, SearchGroup } from '../../model/ranking'

export type RuneSearchRow = SearchEntry & {
  group: SearchGroup
  activate?: () => void
  bookmark?: RuneBookmarkControl
  detail?: string
  render(activate: () => void): UiNode
}
export type RuneSearchTab = {
  rows: RuneSearchRow[]
  status: ResourceStatus | 'unavailable'
  refresh?: () => void
}

const icons = { Skills: 'sparkles', Subagents: 'users', MCP: 'plug', Actions: 'bolt' } as const

function renderSearchRow(ui: UiLibrary, row: RuneSearchRow, selected: boolean, activate: () => void) {
  const { bookmark, detail } = row

  return ui.row({ key: row.id, w: 'full', radius: 6, selected, align: 'center', gap: 4 }, [
    renderRuneBookmark(ui, `search-bookmark-${row.id}`, row.title, bookmark),
    ui.col({ grow: 1, minW: 0 }, [
      row.render(activate),
      detail ? ui.text(detail, { color: 'text-weak', px: 6, truncate: true, noWrap: true }) : null,
    ]),
  ])
}

export function renderRuneSearch(
  ui: UiLibrary,
  panel: {
    editor: Editor
    scroll: RuneScrollViews
    group: SearchGroup
    tab: RuneSearchTab
    counts: Partial<Record<SearchGroup, number>>
    selected?: RuneSearchRow
    matches: RuneSearchRow[]
    activate(row: RuneSearchRow): void
    select(group: SearchGroup): void
    close(): void
  },
) {
  const { editor, group, tab, counts, selected, matches } = panel
  const loading = tab.status === 'loading' && tab.rows.length === 0
  const items = SEARCH_GROUPS.map((id) => ({ id, label: id, icon: icons[id], badge: counts[id]?.toString() }))
  const categories = {
    key: 'search-everything-tabs',
    label: 'Search categories',
    items,
    value: group,
    onChange: ({ value }: UiEvent) => {
      const next = SEARCH_GROUPS.find((item) => item === value)

      if (next) panel.select(next)
    },
  }
  let notice = 'No matching results.'

  if (tab.status === 'error') notice = `Could not load ${group}.`
  else if (tab.status === 'unavailable') notice = 'The selected server is unavailable.'

  return ui.col({ gap: 8, pad: 12, h: 'full', w: 'full' }, [
    ui.field({
      key: 'search-everything-query',
      editor,
      icon: 'magnifying-glass',
      placeholder: 'Search Everything',
      label: 'Search Everything query',
      clearable: editor.Text().length > 0,
      keys: ['ArrowUp', 'ArrowDown'],
      onSubmit: () => {
        if (selected) panel.activate(selected)
      },
    }),
    ui.row({ gap: 8, align: 'center' }, [
      typeof ui.tabs === 'function' ? ui.tabs({ ...categories, size: 'small' }) : ui.segmented(categories),
      ui.spacer(),
      tab.refresh
        ? ui.iconButton({
            key: 'search-everything-refresh',
            icon: 'refresh',
            label: `Refresh ${group} results`,
            disabled: tab.status === 'loading' || tab.status === 'unavailable',
            onPress: tab.refresh,
          })
        : null,
    ]),
    ui.text(group, { key: `search-active-${group}`, weight: 'semibold', color: 'text-strong' }),
    panel.scroll.render(ui, `search-results-${group}`, [
      loading ? ui.loader({ label: `Loading ${group} results` }) : null,
      !loading && (matches.length === 0 || tab.status === 'error') ? ui.text(notice, { color: 'text-weak' }) : null,
      ...matches.map((row) => renderSearchRow(ui, row, row === selected, () => panel.activate(row))),
    ]),
    ui.row({ justify: 'end' }, [
      ui.button({
        key: 'search-everything-close',
        text: 'Close',
        label: 'Close Search Everything',
        onPress: panel.close,
      }),
    ]),
  ])
}
