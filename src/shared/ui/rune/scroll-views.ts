// Rune discards a removed scroll container's position after subsequent frames.
// Keep its key and measured scroll range, without retaining inactive controls.
export function createRuneScrollViews() {
  const ranges = new Map<string, { w: number; h: number }>()
  let current: object | undefined

  return {
    clear() {
      current = undefined
      ranges.clear()
    },
    render(ui: UiLibrary, key: string, children: (UiNode | null)[], horizontal = false) {
      const renderToken = {}

      current = renderToken
      const keys = new Set([...ranges.keys(), key])
      const views = [...keys].map((id) => {
        const range = ranges.get(id)
        const props = { key: id, scrollY: true, scrollX: horizontal, minH: 0, clip: true }

        if (id !== key && range)
          return ui.col({ ...props, h: 0, w: 0, shrink: false, role: 'none', disabled: true }, [
            ui.frame({ ...range, shrink: false, role: 'none' }, []),
          ])

        return ui.col(
          {
            ...props,
            grow: 1,
            w: 'full',
            onScroll: ({ maxX, maxY }) => {
              if (current !== renderToken) return

              ranges.set(id, { w: maxX ?? 0, h: maxY ?? 0 })
            },
          },
          children,
        )
      })

      return ui.col({ w: 'full', minH: 0, grow: 1, gap: 0 }, views)
    },
  }
}

export type RuneScrollViews = ReturnType<typeof createRuneScrollViews>
