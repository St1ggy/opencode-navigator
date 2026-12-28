import { todoSetupHint, todoTabs } from './todo-tabs'

import type { RuneSidebarSection } from './section'

// Let Rune size each mask from the corresponding native control. Nothing
// underneath the mask has a handler, focus target or user-supplied label.
export function loadingBody(ui: UiLibrary, id: RuneSidebarSection, title: string, editor?: Editor, setup = false) {
  const mask = (part: string, control: UiNode) =>
    ui.col(
      {
        key: `loading-${id}-${part}`,
        fill: 'border-weak',
        radius: 4,
        role: 'none',
        w: part === 'archive' || part === 'setup' ? undefined : 'full',
      },
      [control],
    )
  const hidden = { disabled: true, opacity: 0, role: 'none' } as const
  const field = editor
    ? mask('filter', ui.field({ ...hidden, w: 'full', minW: 0, editor, icon: 'magnifying-glass' }))
    : null
  const archive =
    id === 'todo'
      ? ui.row({ justify: 'start', wrap: true, gap: 4 }, [
          setup ? mask('setup', ui.button({ ...hidden, text: 'Todo setup', size: 'small' })) : null,
          mask('archive', ui.button({ ...hidden, text: 'Legacy archive', size: 'small', variant: 'ghost-muted' })),
        ])
      : null
  const tabs =
    id === 'code_mode' || (id === 'subagents' && typeof ui.tabs === 'function')
      ? mask(
          'tabs',
          ui.tabs({
            ...hidden,
            size: 'small',
            value: 'active',
            items: [
              { id: 'active', label: 'Active', disabled: true },
              { id: 'recent', label: 'Recent', disabled: true },
            ],
          }),
        )
      : null

  const filters =
    id === 'todo'
      ? ui.col({ w: 'full', gap: 8 }, [
          field,
          mask('tabs', todoTabs(ui, 'all')),
          mask('status', ui.text('Loading Todo', { opacity: 0, role: 'none' })),
        ])
      : field
  const hint = setup ? mask('hint', ui.text(todoSetupHint, { opacity: 0, role: 'none', size: 12 })) : null

  return [
    ui.col({ key: `loading-${id}`, role: 'status', label: `Loading ${title}`, gap: 6, w: 'full' }, [
      filters,
      tabs,
      id === 'todo' ? hint : mask('status', ui.loader({ opacity: 0, role: 'none' })),
      archive,
    ]),
  ]
}
