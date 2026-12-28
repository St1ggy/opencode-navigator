export function renderRunePortableSettings(
  ui: UiLibrary,
  view: {
    editor: Editor
    busy: boolean
    ready: boolean
    worktree: boolean
    scope: 'global' | 'worktree'
    message?: string
    preview?: { json: string; skipped: string[] }
    selectScope(scope: 'global' | 'worktree'): void
    read(): void
    copy(): void
    review(): void
    apply(): void
    back(): void
    close(): void
  },
) {
  const { busy, preview, scope } = view
  const scopeLabel = scope === 'worktree' ? 'Worktree' : 'Global'
  const scopeSelector = ui.segmented({
    label: 'Portable settings scope',
    value: scope,
    items: [{ id: 'global', label: 'Global' }, ...(view.worktree ? [{ id: 'worktree', label: 'Worktree' }] : [])],
    onChange: ({ value }) => {
      if (!busy && (value === 'global' || value === 'worktree')) view.selectScope(value)
    },
  })
  const contents = preview
    ? [
        ui.text('Apply only the displayed settings to the selected scope.', { wrap: true }),
        ui.text(preview.json, { wrap: true }),
        ...(preview.skipped.length > 0 ? [ui.text(`Skipped: ${preview.skipped.join(', ')}`, { wrap: true })] : []),
      ]
    : [
        ui.field({
          key: 'navigator-portable-input',
          editor: view.editor,
          label: 'Portable settings JSON',
          placeholder: 'Paste Navigator settings JSON',
          multiline: true,
          w: 'full',
          disabled: busy || !view.ready,
          onSubmit: view.review,
        }),
      ]

  return ui.frame(
    {
      w: 'full',
      h: 'full',
      pad: 12,
      gap: 8,
      keys: preview ? ['Escape'] : undefined,
      onKey: preview ? view.back : undefined,
    },
    [
      preview ? ui.text(`Scope: ${scopeLabel}`) : scopeSelector,
      busy ? ui.loader({ label: 'Loading Navigator settings' }) : null,
      view.message ? ui.text(view.message, { wrap: true }) : null,
      ui.col({ key: 'navigator-portable-content', w: 'full', grow: 1, minH: 0, scrollY: true }, contents),
      ui.row({ gap: 6, justify: 'end' }, [
        ui.button({
          key: 'navigator-portable-back',
          text: preview ? 'Back' : 'Close',
          disabled: busy && preview !== undefined,
          onPress: preview ? view.back : view.close,
        }),
        preview
          ? null
          : ui.button({ key: 'navigator-portable-reload', text: 'Reload', disabled: busy, onPress: view.read }),
        preview
          ? null
          : ui.button({
              key: 'navigator-portable-copy',
              text: 'Copy settings',
              disabled: busy || !view.ready,
              onPress: view.copy,
            }),
        ui.button({
          key: preview ? 'navigator-portable-apply' : 'navigator-portable-review',
          text: preview ? 'Apply' : 'Preview import',
          disabled: busy || !view.ready,
          onPress: preview ? view.apply : view.review,
        }),
      ]),
    ],
  )
}
