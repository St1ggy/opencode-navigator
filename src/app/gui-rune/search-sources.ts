import { renderRuneMcpRow } from '../../entities/mcp/rune'
import { renderRuneQuickAction } from '../../entities/quick-action/rune'

import type { RuneQuickAction } from '../../entities/quick-action/rune'
import type { RuneSearchRow, RuneSearchTab, SearchGroup } from '../../features/search-everything/rune'
import type { RuneMcpPanel, RuneSkillsPanel, RuneSubagentsPanel } from '../../pages/navigator/rune'

export type RuneSearchSources = {
  skills(session: Session): RuneSkillsPanel
  mcp(session: Session): RuneMcpPanel
  subagents(session: Session): RuneSubagentsPanel
  quickActions(session: Session): RuneQuickAction[]
}

function row(
  ui: UiLibrary,
  group: SearchGroup,
  id: string,
  title: string,
  description: string,
  options: { action: string; press?: () => void; disabled?: boolean; keywords?: string },
): RuneSearchRow {
  return {
    id,
    group,
    title,
    description,
    keywords: options.keywords,
    render: () => {
      const control = ui.button({
        key: `search-${id}`,
        text: options.action,
        label: `${options.action} ${title}`,
        disabled: options.disabled || !options.press,
        onPress: options.press,
      })

      return ui.settingsRow({ id, title, description }, control)
    },
  }
}

function skillRows(ui: UiLibrary, panel: RuneSkillsPanel, allowDialog: () => boolean) {
  const skills = panel.skills ?? []
  const counts = new Map<string, number>()

  for (const skill of skills) counts.set(skill.id, (counts.get(skill.id) ?? 0) + 1)

  return skills.map((skill) => {
    const unique = counts.get(skill.id) === 1
    const id = `skill-${JSON.stringify([skill.id, skill.path])}`

    return row(
      ui,
      'Skills',
      id,
      skill.name,
      unique ? (skill.description ?? skill.path ?? '') : 'Ambiguous Skill identity',
      {
        action: 'Review',
        keywords: skill.path,
        disabled: !unique || !panel.writable,
        press: () => void panel.activate(skill, allowDialog),
      },
    )
  })
}

export function runeSearchTab(
  ui: UiLibrary,
  sources: RuneSearchSources,
  session: Session,
  group: SearchGroup,
  close: () => void,
  allowDialog: () => boolean,
): RuneSearchTab {
  if (group === 'Skills') {
    const panel = sources.skills(session)

    return {
      status: panel.status === 'ready' && !panel.skills ? 'error' : panel.status,
      refresh: panel.refresh,
      rows: skillRows(ui, panel, allowDialog),
    }
  }

  if (group === 'MCP') {
    const panel = sources.mcp(session)

    return {
      status: panel.catalog?.status ?? 'unavailable',
      refresh: panel.refresh,
      rows: (panel.rows ?? []).map((item) => ({
        id: item.name,
        group,
        title: item.name,
        description: typeof item.status === 'string' ? item.status : '',
        render: () => renderRuneMcpRow(ui, panel, item, 'search-'),
      })),
    }
  }

  if (group === 'Subagents') {
    const panel = sources.subagents(session)

    return {
      status: panel.status,
      refresh: panel.refresh,
      rows: panel.rows.map(({ id, title, busy }) => {
        const activity = busy ? 'Running' : 'Idle'

        return row(ui, group, id, title, busy === undefined ? 'Status unavailable' : activity, {
          action: 'Open Subagent',
          keywords: id,
          press: () => {
            close()
            panel.open(id)
          },
        })
      }),
    }
  }

  return {
    status: 'ready',
    rows: sources.quickActions(session).map((action) => ({
      id: action.id,
      group,
      title: action.label,
      description: action.disabled ?? '',
      keywords: action.id,
      render: () => renderRuneQuickAction(ui, action, 'search-', close),
    })),
  }
}
