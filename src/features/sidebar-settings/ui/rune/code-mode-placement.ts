import type { PluginSettings } from '../../../../shared/config'

type Placement = PluginSettings['codeModePlacement']
type Scope = 'global' | 'worktree'

export function renderRuneCodeModePlacement(
  ui: UiLibrary,
  view: {
    scope: Scope
    worktree: boolean
    value?: Placement
    busy: boolean
    dirty: boolean
    message?: string
    selectScope(scope: Scope): void
    selectPlacement(placement: Placement): void
    cancel(): void
    reload(): void
    save(): void
  },
) {
  const { busy } = view

  return ui.col({ w: 'full', pad: 12, gap: 10 }, [
    view.worktree
      ? ui.tabs({
          label: 'Code Mode settings scope',
          size: 'small',
          value: view.scope,
          items: [
            { id: 'global', label: 'Global', disabled: busy },
            { id: 'worktree', label: 'Worktree', disabled: busy },
          ],
          onChange: ({ value }) => {
            if (value === 'global' || value === 'worktree') view.selectScope(value)
          },
        })
      : ui.text('Scope: Global', { color: 'text-weak' }),
    ui.text('Choose where to show Execute activity. This does not change MCP routing or connections.', { wrap: true }),
    view.value
      ? ui.tabs({
          label: 'Code Mode placement',
          size: 'small',
          value: view.value,
          items: [
            { id: 'mcp', label: 'Inside MCP', disabled: busy },
            { id: 'section', label: 'Separate section', disabled: busy },
          ],
          onChange: ({ value }) => {
            if (value === 'mcp' || value === 'section') view.selectPlacement(value)
          },
        })
      : null,
    busy ? ui.loader({ label: 'Working on Code Mode settings' }) : null,
    view.message ? ui.text(view.message, { wrap: true, role: 'status' }) : null,
    ui.row({ gap: 6, justify: 'end' }, [
      ui.button({ key: 'code-mode-placement-cancel', text: 'Cancel', disabled: busy, onPress: view.cancel }),
      ui.button({ key: 'code-mode-placement-reload', text: 'Reload', disabled: busy, onPress: view.reload }),
      ui.button({ key: 'code-mode-placement-save', text: 'Save', disabled: busy || !view.dirty, onPress: view.save }),
    ]),
  ])
}
