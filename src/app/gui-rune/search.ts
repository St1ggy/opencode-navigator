import { renderRuneSearch } from '../../features/search-everything/rune'

import { sameRuneSession } from './route'
import { runeSearchTab } from './search-sources'

import type { SearchGroup } from '../../features/search-everything/rune'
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
  const changed = context.CreateSignal()
  const isOpen = () => Dialog.IsOpen(dialogID)
  let target: Session | undefined
  let group: SearchGroup = 'Skills'

  function close() {
    target = undefined

    if (isOpen()) Dialog.Close()
  }

  Sessions.RoutedChanged.Connect(() => {
    if (target && !sameRuneSession(target, routed())) close()
  })
  Server.Connected.Connect(close)

  context.AddDialog({
    id: dialogID,
    title: 'Search Everything',
    size: 'large',
    onDismiss: () => {
      target = undefined
    },
    render: () => {
      const session = routed()

      if (!session || !target || !sameRuneSession(target, session)) return null

      const tab = runeSearchTab(ui, sources, session, group, close, isOpen)

      return renderRuneSearch(ui, {
        editor,
        tab,
        group,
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

    target = session
    group = 'Skills'
    editor.SetText('')
    Dialog.Open(dialogID)
  }
}
