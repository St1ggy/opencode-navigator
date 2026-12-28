export function renderRuneSortableRow(
  ui: UiLibrary,
  row: {
    id: string
    label: string
    dragGroup: string
    disabled: boolean
    picked: boolean
    pick(): void
    keyPress(key: string | undefined): void
    drop(from: string | undefined, placement: UiEvent['placement']): void
  },
  control: UiNode,
) {
  const canDrag = typeof ui.dragItem === 'function' && typeof ui.dropZone === 'function'
  const label = ui.button({
    key: `reorder-${row.id}`,
    text: row.label,
    label: `Reorder ${row.label}`,
    help: 'Press Enter, use arrow keys, then press Enter again. Escape cancels.',
    size: 'small',
    variant: 'ghost-muted',
    pressed: row.picked,
    disabled: row.disabled,
    onPress: row.pick,
  })
  const keyboard = ui.frame(
    {
      keys: row.picked ? ['ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape'] : undefined,
      onKey: ({ keyName }) => row.keyPress(keyName),
    },
    [label],
  )
  const glyph = ui.row({ w: 24, h: 24, align: 'center', justify: 'center' }, [
    ui.icon('dot-grid', { size: 14, role: 'none' }),
  ])
  const grip = canDrag
    ? ui.dragItem(
        {
          key: `grip-${row.id}`,
          data: row.id,
          group: row.dragGroup,
          cursor: 'grab',
          disabled: row.disabled,
          w: 24,
          h: 24,
          shrink: false,
        },
        [glyph],
      )
    : null
  const children = ui.row({ gap: 8, w: 'full', minH: 32, align: 'center', px: 6 }, [
    grip,
    keyboard,
    ui.spacer(),
    control,
  ])
  const key = `order-${row.id}`

  return canDrag
    ? ui.dropZone(
        {
          key,
          group: row.dragGroup,
          w: 'full',
          disabled: row.disabled,
          onDrop: ({ data, placement }) => row.drop(data, placement),
        },
        [children],
      )
    : ui.col({ key, w: 'full' }, [children])
}
