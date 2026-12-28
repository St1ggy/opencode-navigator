import { buildSkillGroupedView, renderRuneSkillRow } from '../../../../entities/skill/rune'
import { matchesFilter } from '../../../../shared/lib/text-filter'
import { renderRuneBookmarkedRow } from '../../../../shared/ui/rune'

import { renderRuneCatalogOverflow } from './catalog-list'
import { catalogBuckets } from './catalog-preferences'
import { renderRuneSectionFilter } from './section-filter'

import type { RuneSkill } from '../../../../entities/skill/rune'
import type { RuneCatalogPreferences } from './catalog-preferences'

export type RuneSkillsPanel = {
  status: ResourceStatus | 'unavailable'
  skills: readonly RuneSkill[] | undefined
  writable: boolean
  refresh: () => void
  activate: (skill: RuneSkill, allowDialog?: () => boolean) => Promise<void>
}

function renderSkills(ui: UiLibrary, panel: RuneSkillsPanel, query: string, preferences: RuneCatalogPreferences) {
  if (panel.status === 'unavailable') return ui.text('The selected server is unavailable.', { color: 'text-weak' })

  if (!panel.skills)
    return panel.status === 'loading'
      ? ui.loader({ label: 'Loading Skills' })
      : ui.text('Could not load Skills.', { color: 'text-weak' })

  if (panel.skills.length === 0) return ui.text('No Skills in this workspace.', { color: 'text-weak' })

  const counts = new Map<string, number>()

  for (const skill of panel.skills) counts.set(skill.id, (counts.get(skill.id) ?? 0) + 1)

  const grouped = buildSkillGroupedView(
    panel.skills.map((skill) => ({ ...skill, location: skill.path })),
    preferences.skills,
    preferences.skillGroups,
    preferences.recentSkills,
  )
  const matches = grouped.filter((skill) =>
    matchesFilter(query, skill.name, skill.description, skill.assignedGroup, skill.bucket),
  )
  const view = preferences.list('skills', matches, query)

  if (matches.length === 0) return ui.text('No matching Skills.', { color: 'text-weak' })

  const buckets = [...catalogBuckets(view.rows)].map(([group, skills]) => {
    const rows = skills.map((skill) => {
      const { id, name, path } = skill
      const key = `skill-${JSON.stringify([id, path])}`
      const bookmark = path ? preferences.bookmark({ kind: 'skill', key: path }) : undefined
      const review = renderRuneSkillRow(ui, name, {
        key: `${key}-review`,
        label: `Review Skill ${name}`,
        ambiguous: counts.get(id) !== 1,
        writable: panel.writable,
        recent: path !== undefined && preferences.recentSkills.has(path),
        review: () => void panel.activate(skill),
      })

      return renderRuneBookmarkedRow(ui, { key, title: name, bookmark }, review)
    })

    return ui.col({ key: `skill-group-${group}`, w: 'full', gap: 2 }, [
      ui.text(group, { weight: 'semibold', noWrap: true, truncate: true }),
      ui.col({ w: 'full', pl: 8, gap: 2 }, rows),
    ])
  })

  return ui.col({ gap: 10, w: 'full' }, [...buckets, renderRuneCatalogOverflow(ui, 'skills', view)])
}

export function renderSkillsSection(
  ui: UiLibrary,
  panel: RuneSkillsPanel,
  editor: Editor,
  preferences: RuneCatalogPreferences,
) {
  return {
    count: panel.skills?.length,
    actions: [
      ui.iconButton({
        key: 'skills-refresh',
        icon: 'refresh',
        size: 'small',
        label: 'Refresh Skills',
        help: 'Refresh Skills',
        disabled: panel.status === 'loading' || panel.status === 'unavailable',
        onPress: panel.refresh,
      }),
    ],
    body: () => [
      renderRuneSectionFilter(ui, editor, 'skills-query', 'Filter Skills', 'Filter skills and groups'),
      panel.status === 'error' && panel.skills ? ui.text('Could not refresh Skills.', { color: 'text-weak' }) : null,
      renderSkills(ui, panel, editor.Text(), preferences),
    ],
  }
}
