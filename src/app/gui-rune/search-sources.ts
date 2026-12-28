import { canToggleRuneMcp, renderRuneMcpRow } from '../../entities/mcp/rune'
import { renderRuneQuickAction } from '../../entities/quick-action/rune'
import { renderRuneSkillRow } from '../../entities/skill/rune'
import { describeRuneSubagent } from '../../pages/navigator/rune'

import type { RuneQuickAction } from '../../entities/quick-action/rune'
import type { RuneSearchRow, RuneSearchTab, SearchGroup } from '../../features/search-everything/rune'
import type { RuneMcpPanel, RuneSkillsPanel, RuneSubagentsPanel } from '../../pages/navigator/rune'
import type { RunePresetSnapshot } from '../rune-preferences-helper/contract'
import type { createRuneCatalogPreferences } from './catalog-preferences'

export type RuneSearchSources = {
  skills(session: Session): RuneSkillsPanel
  mcp(session: Session): RuneMcpPanel
  subagents(session: Session): RuneSubagentsPanel
  quickActions(session: Session): RuneQuickAction[]
  catalog(): RunePresetSnapshot | undefined
  loadCatalog(session: Session): void
  bookmark: ReturnType<typeof createRuneCatalogPreferences>['bookmark']
}

function skillRows(ui: UiLibrary, sources: RuneSearchSources, session: Session, allowDialog: () => boolean) {
  const panel = sources.skills(session)
  const skills = [...(panel.skills ?? [])]
  const catalog = sources.catalog()?.catalog
  const favorites = new Set(catalog?.skills)
  const recent = new Map(catalog?.recentSkills.map((path, index) => [path, index]))
  const counts = new Map<string, number>()

  for (const skill of skills) counts.set(skill.id, (counts.get(skill.id) ?? 0) + 1)

  skills.sort((a, b) => {
    const left = a.path ?? ''
    const right = b.path ?? ''

    return (
      Number(favorites.has(right)) - Number(favorites.has(left)) ||
      (recent.get(left) ?? Infinity) - (recent.get(right) ?? Infinity) ||
      a.name.localeCompare(b.name)
    )
  })
  const rows = skills.map((skill): RuneSearchRow => {
    const ambiguous = counts.get(skill.id) !== 1
    const id = `skill-${JSON.stringify([skill.id, skill.path])}`
    const detail = skill.path && catalog?.skillGroups[skill.path]

    return {
      id,
      group: 'Skills',
      title: skill.name,
      description: ambiguous ? 'Ambiguous Skill identity' : (skill.description ?? skill.path ?? ''),
      keywords: `${skill.path ?? ''} ${detail ?? ''}`,
      detail,
      bookmark: skill.path ? sources.bookmark(session, { kind: 'skill', key: skill.path }) : undefined,
      activate: !ambiguous && panel.writable ? () => void panel.activate(skill, allowDialog) : undefined,
      render: (activate) =>
        renderRuneSkillRow(ui, skill.name, {
          key: `search-${id}`,
          label: `Review ${skill.name}`,
          ambiguous,
          writable: panel.writable,
          review: activate,
        }),
    }
  })

  return {
    status: panel.status === 'ready' && !panel.skills ? ('error' as const) : panel.status,
    refresh: panel.refresh,
    rows,
  }
}

function mcpRows(ui: UiLibrary, sources: RuneSearchSources, session: Session): RuneSearchTab {
  const panel = sources.mcp(session)
  const catalog = sources.catalog()?.catalog
  const favorites = new Set(catalog?.mcp)
  const rows = [...(panel.rows ?? [])]

  rows.sort((a, b) => Number(favorites.has(b.name)) - Number(favorites.has(a.name)) || a.name.localeCompare(b.name))

  return {
    status: panel.catalog?.status ?? 'unavailable',
    refresh: panel.refresh,
    rows: rows.map((item) => {
      const detail = catalog?.mcpGroups[item.name]

      return {
        id: item.name,
        group: 'MCP',
        title: item.name,
        description: typeof item.status === 'string' ? item.status : '',
        keywords: detail,
        detail,
        bookmark: sources.bookmark(session, { kind: 'mcp', key: item.name }),
        activate:
          canToggleRuneMcp(panel, item.status) && !panel.pending(item.name)
            ? () => void panel.setConnected(item.name, item.status !== 'connected')
            : undefined,
        render: (activate) => renderRuneMcpRow(ui, panel, item, 'search-', activate),
      }
    }),
  }
}
export function runeSearchTab(
  ui: UiLibrary,
  sources: RuneSearchSources,
  session: Session,
  group: SearchGroup,
  close: () => void,
  allowDialog: () => boolean,
): RuneSearchTab {
  if (group === 'Skills') return skillRows(ui, sources, session, allowDialog)

  if (group === 'MCP') return mcpRows(ui, sources, session)

  if (group === 'Subagents') {
    const panel = sources.subagents(session)

    return {
      status: panel.status,
      refresh: panel.refresh,
      rows: panel.rows.map((item) => {
        const { id, title } = item.session
        const description = describeRuneSubagent(item, panel.now)

        return {
          id,
          group,
          title,
          description,
          activate: () => {
            close()
            panel.open(id)
          },
          render: (activate) =>
            ui.settingsRow(
              { id, title, description },
              ui.button({
                key: `search-${id}`,
                text: 'Open Subagent',
                label: `Open Subagent ${title}`,
                onPress: activate,
              }),
            ),
          keywords: id,
        }
      }),
    }
  }

  return {
    status: 'ready',
    rows: sources.quickActions(session).map(({ run, ...action }) => ({
      id: action.id,
      group,
      title: action.label,
      description: action.disabled ?? '',
      keywords: action.id,
      bookmark: sources.bookmark(session, { kind: 'action', key: action.id }),
      activate:
        run && !action.disabled
          ? () => {
              close()
              run()
            }
          : undefined,
      render: (activate) => renderRuneQuickAction(ui, { ...action, run: run && activate }, 'search-'),
    })),
  }
}
