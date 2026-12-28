import { SECTION_DEFINITIONS } from '../../../../shared/config'

import type { layoutPresetPreview, mcpPresetPreview } from '../../../../shared/lib/preset-preview'

export type RunePresetReview = {
  name: string
  layout?: ReturnType<typeof layoutPresetPreview>
  mcp?: ReturnType<typeof mcpPresetPreview>
  blocked?: string
  persist?: boolean
}

const changes = {
  connect: 'Connect',
  disconnect: 'Disconnect',
  unchanged: 'Unchanged',
  missing: 'Skipped: server not found',
  unavailable: 'Skipped: connection unavailable',
} as const
const priority = { connect: 0, disconnect: 0, missing: 1, unavailable: 1, unchanged: 2 } as const

function yesNo(value: boolean, labels: readonly [string, string]) {
  return value ? labels[0] : labels[1]
}

export function renderRunePresetReview(ui: UiLibrary, review: RunePresetReview) {
  const persistence = review.persist
    ? 'Connection states will be remembered for this scope.'
    : 'Connection states are temporary.'
  const mcp = [...(review.mcp?.rows ?? [])]

  mcp.sort((left, right) => priority[left.change] - priority[right.change])

  return [
    ui.text(`Preview: ${review.name}`, { weight: 'semibold' }),
    review.mcp ? ui.text(persistence, { color: 'text-weak', wrap: true }) : null,
    ...(review.layout?.rows.map((row) => {
      const title = SECTION_DEFINITIONS.find((item) => item.name === row.section)?.label ?? row.section
      const visibility = row.visibility.map((value) => yesNo(value, ['Shown', 'Hidden'])).join(' → ')
      const expansion = row.expansion.map((value) => yesNo(value, ['Expanded', 'Collapsed'])).join(' → ')

      return ui.settingsRow(
        { id: row.section, title, description: `${visibility} · ${expansion}` },
        ui.text(row.position.join(' → '), { color: 'text-weak' }),
      )
    }) ?? []),
    ...mcp.map((row) =>
      ui.settingsRow({ id: row.name, title: row.name, description: row.status }, ui.text(changes[row.change])),
    ),
  ]
}

export function renderRuneProjectReview(ui: UiLibrary, project: { file: string; after: string; replace: boolean }) {
  return [
    ui.text(`File preview: ${project.file}`, { weight: 'semibold' }),
    ui.text('Review the exact file before saving it in the selected workspace.', { wrap: true }),
    project.replace ? ui.text('Saving can replace a project profile with the same name.', { wrap: true }) : null,
    typeof ui.code === 'function'
      ? ui.code({ content: project.after, language: 'json', wrap: true })
      : ui.text(project.after, { wrap: true }),
  ]
}

export function renderRuneProjectReplacement(
  ui: UiLibrary,
  options: { replace: boolean; setReplace(checked: boolean): void } | undefined,
  previewingFile: boolean,
  busy: boolean,
) {
  if (!options || previewingFile) return null

  const label = 'Allow replacing a project profile with the same name'

  return ui.settingsRow(
    { id: 'project-replace', title: label },
    ui.switch({
      key: 'preset-project-replace',
      label,
      checked: options.replace,
      disabled: busy,
      onChange: () => options.setReplace(!options.replace),
    }),
  )
}
