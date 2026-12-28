import { renderRunePresetReview, renderRuneProjectReplacement, renderRuneProjectReview } from './preset-review'

import type { RunePresetReview } from './preset-review'

export type RunePresetKind = 'layout' | 'mcp'

export function renderRunePresets(
  ui: UiLibrary,
  options: {
    kind: RunePresetKind
    scope: string
    worktree: boolean
    busy: boolean
    message?: string
    names?: string[]
    review?: RunePresetReview
    project?: { file: string; after: string; replace: boolean }
    projectOptions?: { replace: boolean; setReplace(checked: boolean): void; preview(): void }
    saveProject(): void
    select(name: string): void
    manage(name?: string): void
    selectScope(scope: string): void
    refresh(): void
    back(): void
    close(): void
    apply(): void
  },
) {
  const { kind, review, project, projectOptions, busy, names } = options
  const reviewing = review !== undefined
  const body = review
    ? renderRunePresetReview(ui, review)
    : (names?.map((name) =>
        ui.settingsRow(
          { id: name, title: name },
          ui.row({ gap: 6 }, [
            ui.button({
              key: `preview-preset-${name}`,
              text: 'Preview',
              label: `Preview ${name}`,
              disabled: busy,
              onPress: () => options.select(name),
            }),
            ui.button({
              key: `manage-preset-${name}`,
              text: 'Manage',
              label: `Manage ${name}`,
              disabled: busy,
              onPress: () => options.manage(name),
            }),
          ]),
        ),
      ) ?? [])
  const scopeName = options.scope === 'worktree' ? 'Worktree' : 'Global'
  const emptyList = !review && names?.length === 0
  const apply = review
    ? ui.button({
        key: project ? 'preset-save-project' : 'preset-apply',
        text: project ? 'Save project profile' : 'Apply',
        disabled: busy || (!project && Boolean(review.blocked)),
        onPress: project ? options.saveProject : options.apply,
      })
    : null
  const save =
    !review && names && !busy
      ? ui.button({ key: 'preset-save', text: 'Save current as preset', onPress: () => options.manage() })
      : null
  const saveAsProject =
    review && !project && projectOptions
      ? ui.button({
          key: 'preset-preview-project',
          text: 'Save as project profile',
          disabled: busy,
          onPress: projectOptions.preview,
        })
      : null
  const projectBody = project && renderRuneProjectReview(ui, project)

  return ui.frame(
    {
      w: 'full',
      h: 'full',
      pad: 12,
      gap: 8,
      keys: review ? ['Escape'] : undefined,
      onKey: review ? options.back : undefined,
    },
    [
      ui.text(kind === 'mcp' ? 'MCP presets' : 'Layout presets', { weight: 'semibold' }),
      review
        ? ui.text(`Scope: ${scopeName}`)
        : ui.segmented({
            label: 'Preset scope',
            value: options.scope,
            items: [
              { id: 'global', label: 'Global' },
              ...(options.worktree ? [{ id: 'worktree', label: 'Worktree' }] : []),
            ],
            onChange: ({ value }) => {
              if (value && !busy) options.selectScope(value)
            },
          }),
      busy ? ui.loader({ label: 'Updating preset data' }) : null,
      options.message ? ui.text(options.message, { wrap: true, color: 'text-weak' }) : null,
      review?.blocked ? ui.text(review.blocked, { wrap: true, color: 'text-weak' }) : null,
      ui.col({ key: 'preset-content', scrollY: true, minH: 0, grow: 1, w: 'full' }, projectBody ?? body),
      renderRuneProjectReplacement(ui, projectOptions, project !== undefined, busy),
      emptyList ? ui.text('No saved presets.', { color: 'text-weak' }) : null,
      ui.row({ align: 'center', justify: 'end', gap: 6 }, [
        ui.button({
          key: 'preset-close',
          text: review ? 'Back' : 'Close',
          disabled: busy && reviewing,
          onPress: review ? options.back : options.close,
        }),
        ui.button({ key: 'preset-refresh', text: 'Refresh', disabled: busy, onPress: options.refresh }),
        apply,
        saveAsProject,
        save,
      ]),
    ],
  )
}
