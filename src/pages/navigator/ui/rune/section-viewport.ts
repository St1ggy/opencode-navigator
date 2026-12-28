export function sectionViewport(ui: UiLibrary, scroll: { restore: number; record(y: number): void }, rows: UiNode[]) {
  // Keep the real rows mounted. For the first layout in the new surface,
  // one viewport plus the spacer puts the bottom at the previous offset.
  const transfer = scroll.restore > 0

  return ui.col(
    {
      key: 'navigator-sections',
      scrollY: true,
      stickBottom: transfer,
      onScroll: ({ y }) => {
        if (typeof y === 'number') scroll.record(y)
      },
      minH: 0,
      grow: 1,
      w: 'full',
      px: 12,
      py: 6,
    },
    [
      ui.col({ h: transfer ? 'full' : undefined, shrink: false, w: 'full', gap: 5 }, rows),
      transfer
        ? ui.frame({ key: 'navigator-scroll-transfer', h: scroll.restore, shrink: false, role: 'none' }, [])
        : null,
    ],
  )
}
