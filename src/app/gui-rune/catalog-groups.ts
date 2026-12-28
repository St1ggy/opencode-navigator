import { chooseRuneGroup } from '../../features/sidebar-settings/rune'

import { runePresetDefaults } from './preset-defaults'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { createRuneCatalogPreferences } from './catalog-preferences'
import type { createRuneMcp } from './mcp'
import type { createRunePreferences } from './preferences'
import type { createRuneSkills } from './skills'

export function createRuneCatalogGroups(
  context: WindowContext,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  catalog: ReturnType<typeof createRuneCatalogPreferences>,
  mcp: ReturnType<typeof createRuneMcp>['panel'],
  skills: ReturnType<typeof createRuneSkills>,
) {
  const { Dialog, Toast } = context.services
  let open = false

  return async function manage(session: Session, kind: 'mcp' | 'skill') {
    const revision = catalog.revision()
    const current = () => revision === catalog.revision() && sameRuneSession(session, routed())

    if (open || !current()) return

    open = true
    try {
      const saved = await preferences.read(runeLocalPreferenceScope(session, context.services.Servers))
      const { snapshot } = await runePresetDefaults(context, session, saved)

      if (!current()) return

      const items = new Map<string, { key: string; label: string }>()

      if (kind === 'mcp') {
        const servers = mcp(session).rows ?? []

        for (const { name } of servers) items.set(name, { key: name, label: name })
      } else {
        const entries = skills(session).skills ?? []

        for (const { name, path } of entries) if (path) items.set(path, { key: path, label: `${name} (${path})` })
      }

      const title = kind === 'mcp' ? 'MCP groups' : 'Skill groups'

      if (items.size === 0) {
        await Dialog.AlertAsync({ title, body: 'No entries with a known identity are loaded for this session.' })

        return
      }

      const edit = await chooseRuneGroup(Dialog, {
        title,
        items: [...items.values()].sort((left, right) => left.label.localeCompare(right.label)),
        assignments: kind === 'mcp' ? snapshot.catalog.mcpGroups : snapshot.catalog.skillGroups,
        current,
      })

      if (
        edit &&
        (await catalog.save(session, { kind: 'group', item: { kind, key: edit.key }, group: edit.group }, revision))
      )
        Toast.Show({ title: 'Group assignment saved' })
    } catch {
      if (current()) Toast.Show({ title: 'Could not load or save groups', variant: 'error' })
    } finally {
      open = false
    }
  }
}
