import { runeMcpPreview } from './mcp-preset'
import { runePresetDefaults } from './preset-defaults'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { DesiredMcpStates } from '../../shared/config'
import type { createRuneMcp } from './mcp'
import type { createRunePreferences } from './preferences'

type PresetDefaults = Awaited<ReturnType<typeof runePresetDefaults>>

export function runeMcpPersistence({ saved, snapshot, warning }: PresetDefaults, worktree: boolean, remote = false) {
  if (remote && worktree) return saved.worktree?.persistMcp === true

  const explicit = (worktree ? saved.worktree?.persistMcp : undefined) ?? saved.global.persistMcp

  return explicit ?? (!warning && (snapshot.global.persistMcp ?? true))
}

export function createRuneMcpPreferenceWriter(
  context: WindowContext,
  preferences: ReturnType<typeof createRunePreferences>,
) {
  return async (session: Session, states: DesiredMcpStates, current: () => boolean) => {
    const scope = runeLocalPreferenceScope(session, context.services?.Servers)

    if (!scope) return

    try {
      const saved = await preferences.read(scope)

      if (!current()) return

      if (session.serverId !== 'local' && saved.worktree?.persistMcp !== true) return

      const explicit = saved.worktree?.persistMcp ?? saved.global.persistMcp
      const persist = explicit ?? runeMcpPersistence(await runePresetDefaults(context, session, saved), true)

      if (!current() || !persist || scope !== runeLocalPreferenceScope(session, context.services?.Servers)) return

      await preferences.change({ kind: 'connection-states', scope, states }, saved)
    } catch {
      if (current()) context.services.Toast.Show({ title: 'Could not remember the MCP connection', variant: 'error' })
    }
  }
}

export function createRuneMcpRestore(
  context: WindowContext,
  routed: () => Session | undefined,
  defer: (run: () => Promise<void>) => void = (run) => task.defer(run),
) {
  const { Server, Sessions, Toast } = context.services
  let route = routed()
  let generation = 0
  let started = false
  const reset = () => {
    generation++
    started = false
  }

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(route, next)) return

    route = next
    reset()
  })
  Server.Connected.Connect(reset)
  context.Disposing.Connect(reset)

  return function restore(
    session: Session,
    panel: ReturnType<ReturnType<typeof createRuneMcp>['panel']>,
    saved: Awaited<ReturnType<typeof runePresetDefaults>>['snapshot'] | undefined,
  ) {
    if (
      !runeLocalPreferenceScope(session, context.services.Servers) ||
      started ||
      !saved?.restoreMcp ||
      !panel.writable ||
      panel.mutating ||
      // Rune can report a ready, empty catalog before the first MCP event.
      !panel.rows ||
      panel.rows.length === 0
    )
      return

    started = true
    const states = saved.restoreMcp
    const { changes } = runeMcpPreview(panel, panel.rows, states)

    if (changes.length === 0) return

    const captured = generation
    const current = () =>
      captured === generation &&
      sameRuneSession(session, routed()) &&
      !!runeLocalPreferenceScope(session, context.services.Servers)

    defer(async () => {
      if (!current()) return

      try {
        const failures = await panel.applyPreset(states, changes)

        if (failures.length > 0 && current())
          Toast.Show({
            title: 'Could not restore MCP preferences',
            description: failures.join(', '),
            variant: 'error',
          })
      } catch {
        if (current()) Toast.Show({ title: 'Could not restore MCP preferences', variant: 'error' })
      }
    })
  }
}
