import { renderRuneSortableRow } from '../../../../shared/ui/rune'

type Scope = 'global' | 'worktree'

export type RuneOrderedListSettings<Id extends string> = {
  prefix: string
  name: string
  hint: string
  scope: Scope
  worktree: boolean
  busy: boolean
  ready: boolean
  changed: boolean
  dragGroup: string
  items: { id: Id; label: string; expanded?: boolean; limit?: number }[]
  expand(id: Id, checked: boolean): void
  editLimit(id: Id): Promise<void>
  visibility: Partial<Record<Id, boolean>>
  picked?: Id
  announcement?: string
  message?: string
  selectScope(scope: Scope): void
  toggle(id: Id, visible: boolean): void
  pick(id: Id): void
  move(id: Id, key: string | undefined): void
  drop(from: string | undefined, to: Id, placement: UiEvent['placement']): void
  reload(): void
  save(): void
  cancel(): void
}

export function renderRuneOrderedListSettings<Id extends string>(ui: UiLibrary, view: RuneOrderedListSettings<Id>) {
  const canDrag = typeof ui.dragItem === 'function' && typeof ui.dropZone === 'function'
  const scopes = [{ id: 'global', label: 'Global' }, ...(view.worktree ? [{ id: 'worktree', label: 'Worktree' }] : [])]
  const scope = ui.tabs({
    label: `${view.name} scope`,
    value: view.scope,
    items: scopes.map((item) => ({ ...item, disabled: view.busy })),
    size: 'small',
    onChange: ({ value }) => {
      if (value === 'global' || (value === 'worktree' && view.worktree)) view.selectScope(value)
    },
  })
  const rows = view.items.map(({ id, label, expanded, limit }) => {
    const visibility = ui.switch({
      key: `show-${id}`,
      label: `Show ${label} in sidebar`,
      checked: view.visibility[id] !== false,
      disabled: view.busy,
      onChange: ({ checked }) => {
        if (typeof checked === 'boolean') view.toggle(id, checked)
      },
    })

    return renderRuneSortableRow(
      ui,
      {
        id,
        label,
        dragGroup: view.dragGroup,
        disabled: view.busy,
        picked: view.picked === id,
        pick: () => view.pick(id),
        keyPress: (key) => view.move(id, key),
        drop: (from, placement) => view.drop(from, id, placement),
      },
      expanded === undefined
        ? visibility
        : ui.row({ gap: 8, align: 'center' }, [
            limit === undefined
              ? null
              : ui.button({
                  key: `limit-${id}`,
                  label: `${label} item limit: ${limit || 'all'}`,
                  text: `Rows: ${limit || 'All'}`,
                  size: 'small',
                  disabled: view.busy,
                  onPress: () => void view.editLimit(id),
                }),
            ui.text('Visible', { size: 12, color: 'text-weak' }),
            visibility,
            ui.text('Expanded', { size: 12, color: 'text-weak' }),
            ui.switch({
              key: `expand-${id}`,
              label: `Expand ${label} by default`,
              checked: expanded,
              disabled: view.busy,
              onChange: ({ checked }) => {
                if (typeof checked === 'boolean') view.expand(id, checked)
              },
            }),
          ]),
    )
  })

  return ui.frame({ w: 'full', h: 'full', pad: 12, gap: 8 }, [
    scope,
    ui.text(view.hint, {
      wrap: true,
      color: 'text-weak',
    }),
    ui.text(
      canDrag
        ? 'Drag a handle to reorder, or use Enter, arrow keys, and Enter again.'
        : 'To reorder, use Enter, arrow keys, and Enter again.',
      { wrap: true, color: 'text-weak' },
    ),
    view.busy ? ui.loader({ label: `Working on ${view.name}` }) : null,
    view.message ? ui.text(view.message, { wrap: true, role: 'status' }) : null,
    ui.text(view.announcement ?? ' ', {
      key: `${view.prefix}-order-status`,
      role: 'status',
      color: 'text-weak',
      wrap: true,
    }),
    ui.col({ key: `${view.prefix}-order-list`, w: 'full', grow: 1, minH: 0, scrollY: true }, rows),
    ui.row({ gap: 6, justify: 'end' }, [
      ui.button({ key: `${view.prefix}s-cancel`, text: 'Cancel', disabled: view.busy, onPress: view.cancel }),
      ui.button({ key: `${view.prefix}s-reload`, text: 'Reload', disabled: view.busy, onPress: view.reload }),
      ui.button({
        key: `${view.prefix}s-save`,
        text: 'Save',
        disabled: view.busy || !view.ready || !view.changed,
        onPress: view.save,
      }),
    ]),
  ])
}
