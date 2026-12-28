import { canToggleRuneMcp } from '../../entities/mcp/rune'

import { runeMcpPreview } from './mcp-preset'
import { sameRuneSession } from './route'

import type { RuneMcpGroups } from '../../pages/navigator/rune'
import type { DesiredMcpStates } from '../../shared/config'
import type { createRuneMcp } from './mcp'

type FailedGroup = { connected: boolean; names: string[]; message?: string }

export function createRuneMcpGroups(context: WindowContext, routed: () => Session | undefined) {
  const changed = context.CreateSignal()
  const failures = new Map<string, FailedGroup>()
  let generation = 0
  let route = routed()
  const reset = () => {
    generation++
    failures.clear()
  }

  context.Disposing.Connect(reset)
  context.services.Server.Connected.Connect(reset)
  context.services.Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(route, next)) return

    route = next
    reset()
  })

  return function groups(
    session: Session,
    panel: ReturnType<ReturnType<typeof createRuneMcp>['panel']>,
  ): RuneMcpGroups {
    const revision = generation
    const current = () => revision === generation && sameRuneSession(session, routed())

    return (group, members) => {
      const failed = failures.get(group)
      const busy = members.some(({ name, status }) => panel.pending(name) || status === 'pending')
      const eligible = members.filter(({ status }) => canToggleRuneMcp(panel, status))
      const connect = eligible.some(({ status }) => status !== 'connected')
      const targets = eligible.filter(({ status }) => (connect ? status !== 'connected' : status === 'connected'))
      const writable = panel.writable && !panel.mutating && !busy

      async function change(connected: boolean, names: string[]) {
        if (!writable || !current()) return

        const states: DesiredMcpStates = Object.fromEntries(
          names.map((name) => [name, connected ? 'enabled' : 'disabled']),
        )
        const { changes } = runeMcpPreview(panel, members, states)

        failures.delete(group)
        changed.Fire()

        if (changes.length === 0) return

        try {
          const unsettled = await panel.applyGroup(states, changes)

          if (current() && unsettled.length > 0) failures.set(group, { connected, names: unsettled })
        } catch (error) {
          if (current())
            failures.set(group, { connected, names, message: error instanceof Error ? error.message : undefined })
        } finally {
          if (current()) changed.Fire()
        }
      }

      return {
        busy,
        checked: members.every(({ status }) => status === 'connected'),
        connect,
        disabled: !writable || eligible.length === 0,
        toggle: () =>
          change(
            connect,
            targets.map(({ name }) => name),
          ),
        failure: failed && {
          message: failed.message ?? `Could not update ${failed.names.join(', ')}.`,
          disabled: !writable,
          retry: () =>
            change(
              failed.connected,
              eligible.filter(({ name }) => failed.names.includes(name)).map(({ name }) => name),
            ),
        },
      }
    }
  }
}
