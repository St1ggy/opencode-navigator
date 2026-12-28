export type RuneBookmarkControl = { active: boolean; pending: boolean; toggle(): Promise<void> }

export function renderRuneBookmark(ui: UiLibrary, key: string, title: string, control?: RuneBookmarkControl) {
  if (!control) return null

  const label = control.active ? `Remove bookmark for ${title}` : `Bookmark ${title}`

  return ui.iconButton({
    key,
    label,
    help: label,
    icon: control.active ? 'navigator-bookmark-active' : 'navigator-bookmark',
    pressed: control.active,
    size: 'small',
    disabled: control.pending,
    onPress: () => void control.toggle(),
  })
}

export function renderRuneBookmarkedRow(
  ui: UiLibrary,
  row: { key: string; title: string; bookmark?: RuneBookmarkControl; align?: 'start' | 'center' },
  content: UiNode,
) {
  const { key, title, bookmark } = row
  const button = renderRuneBookmark(ui, `bookmark-${key}`, title, bookmark)

  return ui.row({ key, w: 'full', gap: 4, align: row.align ?? 'start', hoverGroup: true }, [
    ui.row({ w: 24, h: 24, shrink: false, revealOnHover: bookmark?.active === false }, [button]),
    ui.col({ grow: 1, minW: 0 }, [content]),
  ])
}
