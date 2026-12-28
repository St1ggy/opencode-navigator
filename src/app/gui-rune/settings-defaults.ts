import { runePresetDefaults } from './preset-defaults'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { createRuneCatalogPreferences } from './catalog-preferences'
import type { createRunePreferences } from './preferences'
import type { createRunePresetLayout } from './preset-layout'

const descriptions = {
  layout: 'Restore configured visibility, expansion and order. Item limits and named presets stay unchanged.',
  behavior: 'Restore shared behavior, including item limits, Quick Actions and terminal settings.',
  mcp: 'Clear remembered MCP states. Saved presets and current connections stay unchanged.',
  trust: 'Ask for confirmation again for all trusted Skill sources across all workspaces.',
  save: 'Use the current visibility, expansion and order for future sessions.',
}

type Action = keyof typeof descriptions | 'reload'

export function createSettingsDefaults(
  context: WindowContext,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  catalog: ReturnType<typeof createRuneCatalogPreferences>,
  layout: ReturnType<typeof createRunePresetLayout>,
) {
  const { Dialog, Servers, Toast } = context.services
  const changed = context.CreateSignal()
  let busy = false

  return (session: Session) => {
    const revision = catalog.revision()
    const key = runeLocalPreferenceScope(session, Servers)
    const current = () =>
      revision === catalog.revision() &&
      sameRuneSession(session, routed()) &&
      key === runeLocalPreferenceScope(session, Servers)

    async function run(action: Action) {
      if (busy || !current() || Dialog.AnyOpen()) return

      busy = true
      changed.Fire()
      try {
        const read = async () => runePresetDefaults(context, session, await preferences.read(key))
        const before = await read()

        if (!current()) return

        if (before.warning) throw new Error(before.warning)

        if (action === 'reload') {
          layout.reload(session, before.snapshot)
          Toast.Show({ title: 'Navigator settings reloaded' })

          return
        }

        const selected =
          action === 'trust' || !key
            ? 'global'
            : await Dialog.SelectAsync({
                title: 'Choose settings scope',
                options: [
                  { value: 'global', label: 'Global' },
                  { value: 'worktree', label: 'Worktree' },
                ],
              })

        if (!current() || (selected !== 'global' && selected !== 'worktree')) return

        const scope = selected === 'global' ? 'global' : key

        if (!scope) return

        const scopeLabel = selected === 'global' ? 'Global' : `Worktree: ${session.directory} (${session.serverId})`
        const label = action === 'trust' ? 'All workspaces' : scopeLabel
        const expectedScope = before.saved[selected]?.revision ?? '{}'
        const saving = action === 'save'
        const value = layout.current(selected === 'worktree', before.snapshot)
        const confirmed = await Dialog.ConfirmAsync({
          title: saving ? 'Save layout as default?' : 'Restore Navigator settings?',
          body: `${label}\n\n${descriptions[action]}`,
          confirmLabel: saving ? 'Save default' : 'Restore',
          destructive: !saving,
        })

        if (!confirmed || !current()) return

        if (action === 'trust') {
          await preferences.change({
            kind: 'clear-trust',
            expected: JSON.stringify(before.saved.catalog.trustedSkills),
          })
        } else if (saving) {
          if (JSON.stringify(value) !== JSON.stringify(layout.current(selected === 'worktree', before.snapshot)))
            throw new Error('Layout changed')

          await preferences.change({ kind: 'sections', scope, expectedScope, layout: value })
        } else {
          await preferences.change({ kind: 'restore', scope, expectedScope, area: action })
        }

        if (!current()) return

        const after = await read()

        if (!current()) return

        if (action === 'layout' || saving) layout.reload(session, after.snapshot, selected)
        else layout.setDefaults(session, after.snapshot)

        Toast.Show({ title: after.warning ?? (saving ? 'Layout default saved' : 'Navigator settings restored') })
      } catch {
        if (current()) Toast.Show({ title: 'Could not verify settings. Reload and retry.', variant: 'error' })
      } finally {
        busy = false
        changed.Fire()
      }
    }

    return { busy, run }
  }
}
