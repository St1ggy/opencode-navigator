import { SEARCH_GROUPS, searchResults } from '../../model/ranking'

import type { SearchEntry, SearchGroup } from '../../model/ranking'

export type RuneSearchRow = SearchEntry & { group: SearchGroup; render(): UiNode }
export type RuneSearchTab = {
  rows: RuneSearchRow[]
  status: ResourceStatus | 'unavailable'
  refresh?: () => void
}

const icons = { Skills: 'sparkles', Subagents: 'users', MCP: 'plug', Actions: 'bolt' } as const
const items = SEARCH_GROUPS.map((group) => ({ id: group, label: group, icon: icons[group] }))

export function renderRuneSearch(
  ui: UiLibrary,
  panel: {
    editor: Editor
    group: SearchGroup
    tab: RuneSearchTab
    select(group: SearchGroup): void
    close(): void
  },
) {
  const { editor, group, tab } = panel
  const query = editor.Text()
  const matches = searchResults(tab.rows, query)
  const loading = tab.status === 'loading' && tab.rows.length === 0
  const results =
    matches.length > 0
      ? ui.settingsList(
          { w: 'full' },
          matches.map((row) => row.render()),
        )
      : null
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
      clearable: query.length > 0,
    }),
    ui.row({ gap: 8, align: 'center' }, [
      ui.segmented({
        key: 'search-everything-tabs',
        label: 'Search categories',
        items,
        value: group,
        onChange: ({ value }) => {
          const next = SEARCH_GROUPS.find((item) => item === value)

          if (next) panel.select(next)
        },
      }),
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
    ui.text(group, { weight: 'semibold', color: 'text-strong' }),
    ui.col({ key: `search-results-${group}`, scrollY: true, minH: 0, grow: 1 }, [
      loading ? ui.loader({ label: `Loading ${group} results` }) : null,
      !loading && (!results || tab.status === 'error') ? ui.text(notice, { color: 'text-weak' }) : null,
      results,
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
