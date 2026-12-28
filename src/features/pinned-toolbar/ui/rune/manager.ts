import { renderRuneSortableRow } from '../../../../shared/ui/rune'

import { iconName } from './toolbar'

export function renderRunePinManager(
  ui: UiLibrary,
  view: {
    editor?: Editor
    label?: string
    items: { id: string; label: string; icons: readonly string[] }[]
    busy: boolean
    changed: boolean
    message?: string
    announcement?: string
    picked?: string
    group: string
    pick(id: string): void
    key(id: string, name?: string): void
    drop(from: string | undefined, to: string, placement: UiEvent['placement']): void
    edit(id?: string): void
    remove(id: string): void
    back(): void
    save(): void
  },
) {
  const { editor, busy } = view
  const rows = view.items.map(({ id, label, icons }) =>
    renderRuneSortableRow(
      ui,
      {
        id,
        label,
        dragGroup: view.group,
        disabled: busy,
        picked: view.picked === id,
        pick: () => view.pick(id),
        keyPress: (name) => view.key(id, name),
        drop: (from, placement) => view.drop(from, id, placement),
      },
      ui.row({ gap: 4, align: 'center', shrink: false }, [
        ...icons.map((icon) => ui.icon(iconName(icon), { size: 16, role: 'none' })),
        ui.iconButton({
          key: `edit-${id}`,
          icon: 'edit',
          label: `Edit ${label}`,
          disabled: busy,
          onPress: () => view.edit(id),
        }),
        ui.iconButton({
          key: `remove-${id}`,
          icon: 'trash',
          label: `Remove ${label}`,
          disabled: busy,
          onPress: () => view.remove(id),
        }),
      ]),
    ),
  )

  return ui.frame(
    {
      w: 'full',
      h: 'full',
      pad: 12,
      gap: 8,
      keys: editor && !view.picked ? ['Escape'] : undefined,
      onKey: editor && !view.picked ? view.back : undefined,
    },
    [
      ui.text(view.label ?? 'Pinned toolbar', { weight: 'semibold', wrap: true }),
      ui.text(
        editor
          ? 'Choose up to three icons and an optional label. Keep at least one icon or a label.'
          : 'These shortcuts are private and shared across workspaces. Drag to reorder, or press Enter, arrows, then Enter.',
        { wrap: true },
      ),
      editor
        ? ui.field({ key: 'pin-label', label: 'Custom label', placeholder: 'Optional label', editor, w: 'full' })
        : null,
      ui.text(view.message ?? view.announcement ?? ' ', { role: 'status', wrap: true }),
      ui.col({ key: view.group, w: 'full', grow: 1, minH: 0, scrollY: true }, rows),
      ui.row({ gap: 6, justify: 'end' }, [
        ui.button({ key: 'pins-back', text: editor ? 'Back' : 'Cancel', disabled: busy, onPress: view.back }),
        ui.button({
          key: 'pins-add',
          text: editor ? 'Add icon' : 'Add shortcut',
          disabled: busy || view.items.length >= (editor ? 3 : 100),
          onPress: () => view.edit(),
        }),
        ui.button({
          key: 'pins-save',
          text: editor ? 'Keep draft' : 'Save',
          disabled: busy || (!editor && !view.changed),
          onPress: view.save,
        }),
      ]),
    ],
  )
}
