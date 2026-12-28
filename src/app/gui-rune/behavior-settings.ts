import { DEFAULT_LIMITS_REFRESH_MINUTES, parseLimitsRefreshMinutes } from '../../shared/config'

import { runeMcpPersistence } from './mcp-preferences'
import { runePresetDefaults } from './preset-defaults'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { RunePresetChange } from '../rune-preferences-helper/contract'
import type { createRuneCatalogPreferences } from './catalog-preferences'
import type { createRunePreferences } from './preferences'
import type { createRunePresetLayout } from './preset-layout'

function interval(snapshot: ReturnType<ReturnType<typeof createRunePresetLayout>['snapshot']>, local: boolean) {
  return (
    (local ? snapshot?.worktree?.limitsRefreshMinutes : undefined) ??
    snapshot?.global.limitsRefreshMinutes ??
    DEFAULT_LIMITS_REFRESH_MINUTES
  )
}

export function createRuneBehaviorSettings(
  context: WindowContext,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  catalog: ReturnType<typeof createRuneCatalogPreferences>,
  layout: ReturnType<typeof createRunePresetLayout>,
) {
  const { Dialog, Toast } = context.services
  const changed = context.CreateSignal()
  let enabledRevision: number | undefined
  let busy = false

  async function overflow(label: string, value: string) {
    const choice = await Dialog.SelectAsync({
      title: `${label} · Toolbar overflow`,
      value,
      options: [
        { value: 'menu', label: 'One row with More' },
        { value: 'wrap', label: 'Wrap to multiple rows' },
      ],
    })

    return choice === 'wrap' || choice === 'menu' ? choice : undefined
  }

  async function edit(session: Session, kind: 'limits' | 'mcp' | 'toolbar', revision: number) {
    const current = () => revision === catalog.revision() && sameRuneSession(session, routed())

    if (busy || !current() || Dialog.AnyOpen()) return

    busy = true
    changed.Fire()
    try {
      const worktree = runeLocalPreferenceScope(session, context.services.Servers)
      const prefs = await runePresetDefaults(context, session, await preferences.read(worktree))

      if (!current()) return

      const titles = { limits: 'Limits refresh scope', mcp: 'Remember MCP states', toolbar: 'Toolbar overflow' }
      const selected = worktree
        ? await Dialog.SelectAsync({
            title: titles[kind],
            options: [
              { value: 'global', label: 'Global' },
              { value: 'worktree', label: 'Worktree' },
            ],
          })
        : 'global'

      if (!current() || (selected !== 'global' && selected !== 'worktree')) return

      const local = selected === 'worktree'
      const scope = local ? worktree : 'global'

      if (!scope) return

      const expectedScope = prefs.saved[selected]?.revision ?? '{}'
      const label = local ? 'Worktree' : 'Global'
      let change: RunePresetChange

      if (kind === 'limits') {
        const text = await Dialog.PromptAsync({
          title: `${label} · Refresh interval in minutes`,
          initial: String(interval(prefs.snapshot, local)),
          confirmLabel: 'Save interval',
        })

        if (text == null || !current()) return

        const value = parseLimitsRefreshMinutes(Number(text))

        if (!value) {
          Toast.Show({ title: 'Enter a whole number of minutes, at least 1.', variant: 'error' })

          return
        }

        change = { kind: 'limits-refresh', scope, expectedScope, value }
      } else if (kind === 'toolbar') {
        const value = await overflow(
          label,
          prefs.snapshot[selected]?.toolbarOverflow ?? prefs.snapshot.global.toolbarOverflow ?? 'menu',
        )

        if (!current() || !value) return

        change = { kind: 'toolbar-overflow', scope, expectedScope, value }
      } else {
        const remember = await Dialog.SelectAsync({
          title: `${label} · Remember MCP states`,
          value: runeMcpPersistence(prefs, local, session.serverId !== 'local') ? 'yes' : 'no',
          options: [
            { value: 'yes', label: 'Remember connections' },
            { value: 'no', label: 'Keep changes temporary' },
          ],
        })

        if (!current() || (remember !== 'yes' && remember !== 'no')) return

        change = { kind: 'remember-mcp', scope, expectedScope, value: remember === 'yes' }
      }

      if ((await catalog.save(session, change, revision)) && current()) Toast.Show({ title: `${label} setting saved` })
    } catch {
      if (current()) Toast.Show({ title: 'Could not save this setting. Reopen it to retry.', variant: 'error' })
    } finally {
      busy = false
      changed.Fire()
    }
  }

  return {
    interval: () => (enabledRevision === catalog.revision() ? interval(layout.snapshot(), true) : undefined),
    settings(session: Session) {
      const revision = catalog.revision()

      return {
        busy,
        minutes: interval(layout.snapshot(), true),
        enabled: enabledRevision === revision,
        toggle(value: boolean) {
          if (revision !== catalog.revision() || !sameRuneSession(session, routed())) return

          enabledRevision = value ? revision : undefined
          changed.Fire()
        },
        edit: (kind: 'limits' | 'mcp' | 'toolbar') => edit(session, kind, revision),
      }
    },
  }
}
