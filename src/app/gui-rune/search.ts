import {
  SEARCH_GROUPS,
  renderRuneSearch,
  searchResults,
  selectedSearchResult,
} from '../../features/search-everything/rune'
import { createRuneScrollViews } from '../../shared/ui/rune'

import { sameRuneSession } from './route'
import { runeSearchTab } from './search-sources'

import type { RuneSearchRow, SearchGroup } from '../../features/search-everything/rune'
import type { RuneSearchSources } from './search-sources'

const dialogID = 'search-everything'

export function createRuneSearch(
  context: WindowContext,
  ui: UiLibrary,
  routed: () => Session | undefined,
  sources: RuneSearchSources,
) {
  const { Dialog, Server, Sessions } = context.services
  const editor = context.CreateEditor()
  const scroll = createRuneScrollViews()
  const changed = context.CreateSignal()
  const isOpen = () => Dialog.IsOpen(dialogID)
  let target: Session | undefined
  let viewSession = routed()
  let group: SearchGroup = 'Skills'
  let selection: Partial<Record<SearchGroup, string>> = {}
  let rendered: { group: SearchGroup; query: string; rows: RuneSearchRow[] } | undefined

  function close() {
    target = undefined
    scroll.clear()
    rendered = undefined

    if (isOpen()) Dialog.Close()
  }

  function syncSession(next: Session | undefined) {
    if (sameRuneSession(viewSession, next)) return

    close()
    viewSession = next
    group = 'Skills'
    selection = {}
    editor.SetText('')
  }

  Sessions.RoutedChanged.Connect(() => syncSession(routed()))
  Server.Connected.Connect(close)
  editor.KeyPressed.Connect((key) => {
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return

    const rows = activeRows()
    const selected = rows && selectedSearchResult(rows, selection[group])

    if (!selected) return

    const index = rows.indexOf(selected) + (key === 'ArrowUp' ? -1 : 1)
    const next = rows[index]

    if (!next) return

    selection[group] = next.id
    changed.Fire()
  })

  function activeRows() {
    return target &&
      isOpen() &&
      sameRuneSession(target, routed()) &&
      rendered?.group === group &&
      rendered.query === editor.Text()
      ? rendered.rows
      : undefined
  }

  context.AddDialog({
    id: dialogID,
    title: 'Search Everything',
    size: 'large',
    onDismiss: () => {
      scroll.clear()
      target = undefined
      rendered = undefined
    },
    render: () => {
      const session = routed()

      if (!session || !target || !sameRuneSession(target, session)) return null

      const query = editor.Text()
      const counts: Partial<Record<SearchGroup, number>> = {}
      const tabs = SEARCH_GROUPS.map((category) => {
        const tab = runeSearchTab(ui, sources, session, category, close, isOpen)
        const matches = searchResults(tab.rows, query)

        if (tab.status === 'ready' || tab.rows.length > 0) counts[category] = matches.length

        return { category, tab, matches }
      })
      const active = tabs.find((entry) => entry.category === group)

      if (!active) return null

      rendered = { group, query, rows: active.matches }

      return renderRuneSearch(ui, {
        scroll,
        editor,
        tab: active.tab,
        group,
        counts,
        matches: active.matches,
        selected: selectedSearchResult(active.matches, selection[group]),
        activate: (row) => {
          if (!row.activate || !activeRows()?.includes(row)) return

          selection[group] = row.id
          changed.Fire()
          row.activate()
        },
        close,
        select: (next) => {
          group = next
          changed.Fire()
        },
      })
    },
  })

  return function open() {
    const session = routed()

    if (!session || Dialog.AnyOpen()) return

    syncSession(session)
    sources.loadCatalog(session)
    target = session
    Dialog.Open(dialogID)
  }
}
