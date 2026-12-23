import type { RuneSkill } from '../../../../entities/skill/rune'

export type RuneSkillsPanel = {
  status: ResourceStatus | 'unavailable'
  skills: readonly RuneSkill[] | undefined
  writable: boolean
  refresh: () => void
  activate: (skill: RuneSkill, allowDialog?: () => boolean) => Promise<void>
}

function renderSkills(ui: UiLibrary, panel: RuneSkillsPanel) {
  if (panel.status === 'unavailable') return ui.text('The selected server is unavailable.', { color: 'text-weak' })

  if (!panel.skills)
    return panel.status === 'loading'
      ? ui.loader({ label: 'Loading Skills' })
      : ui.text('Could not load Skills.', { color: 'text-weak' })

  if (panel.skills.length === 0) return ui.text('No Skills in this workspace.', { color: 'text-weak' })

  const counts = new Map<string, number>()

  for (const skill of panel.skills) counts.set(skill.id, (counts.get(skill.id) ?? 0) + 1)

  const rows = panel.skills.map((skill) => {
    const unique = counts.get(skill.id) === 1
    const activate = ui.button({
      key: `skill-${skill.id}`,
      text: 'Open',
      label: `Review Skill ${skill.name}`,
      disabled: !panel.writable || !unique,
      onPress: () => void panel.activate(skill),
    })

    return ui.settingsRow(
      {
        id: JSON.stringify([skill.id, skill.path]),
        title: skill.name,
        description: unique ? skill.description : 'Ambiguous Skill identity',
      },
      activate,
    )
  })

  return ui.settingsList({ w: 'full' }, rows)
}

export function renderSkillsSection(ui: UiLibrary, panel: RuneSkillsPanel) {
  return ui.col({ gap: 8, w: 'full' }, [
    ui.row({ gap: 6, align: 'center' }, [
      ui.text('Skills', { weight: 'semibold', color: 'text-strong' }),
      ui.spacer(),
      ui.button({
        key: 'skills-refresh',
        text: 'Refresh',
        label: 'Refresh Skills',
        disabled: panel.status === 'loading' || panel.status === 'unavailable',
        onPress: panel.refresh,
      }),
    ]),
    panel.status === 'error' && panel.skills ? ui.text('Could not refresh Skills.', { color: 'text-weak' }) : null,
    renderSkills(ui, panel),
  ])
}
