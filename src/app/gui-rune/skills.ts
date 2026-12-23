import { readRuneSkills } from '../../entities/skill/rune'

import { sameRuneSession } from './route'

import type { RuneSkill } from '../../entities/skill/rune'
import type { RuneSkillsPanel } from '../../pages/navigator/rune'

export function createRuneSkills(context: WindowContext, routed: () => Session | undefined) {
  const { Dialog, Server, Servers, Sessions, Toast } = context.services
  const changed = context.CreateSignal()
  let version = 0
  let epoch = 0
  let disposed = false
  let activating = false
  let lastRoute = routed()

  function refresh() {
    version++
    changed.Fire()
  }

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(lastRoute, next)) return

    lastRoute = next
    epoch++
    refresh()
  })
  Server.Connected.Connect(() => {
    epoch++
    refresh()
  })
  Server.OnEvent('config.updated', { server: '*' }).Connect((event) => {
    const session = routed()

    if (session?.serverId === event.serverId && (!event.directory || event.directory === session.directory)) refresh()
  })
  Server.OnEvent('mcp.', { server: '*' }).Connect((event) => {
    const session = routed()

    if (session?.serverId === event.serverId && (!event.directory || event.directory === session.directory)) refresh()
  })
  context.Disposing.Connect(() => {
    disposed = true
  })

  return function skillsPanel(session: Session): RuneSkillsPanel {
    const ready = Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')
    const path = `/api/skill?location%5Bdirectory%5D=${Server.EncodeUri(session.directory)}`
    const options = { server: session.serverId }
    const resource = ready ? Server.Resource(path, version, false, options) : undefined
    // A native Resource can retain its last payload while the request refreshes.
    const skills = readRuneSkills(resource?.json?.data)
    const writable = () => resource?.status === 'ready' && Server.IsLive() && Server.CanWrite()
    const capturedEpoch = epoch
    const current = () => !disposed && capturedEpoch === epoch && sameRuneSession(session, routed())

    return {
      status: resource?.status ?? 'unavailable',
      skills,
      writable: writable() && !activating,
      refresh: () => {
        if (current()) refresh()
      },
      async activate(skill: RuneSkill, allowDialog?: () => boolean) {
        if (!current() || !writable() || activating || (Dialog.AnyOpen() && !allowDialog?.())) return

        activating = true
        changed.Fire()
        try {
          const confirmed = await Dialog.ConfirmAsync({
            title: `Activate ${skill.name}?`,
            body: `${skill.description || 'No description'}\n\nSource: ${skill.path || 'Unavailable'}\n\nThe skill will resume the current session.`,
            confirmLabel: 'Activate Skill',
          })

          if (!confirmed || !current() || !writable()) return

          const fresh = await Server.RequestAsync('GET', path, undefined, options)

          if (!current() || !writable()) return

          const matches = fresh.ok && readRuneSkills(fresh.json?.data)?.filter((entry) => entry.id === skill.id)
          const [match] = matches || []

          if (
            !matches ||
            matches.length !== 1 ||
            match.path !== skill.path ||
            match.name !== skill.name ||
            match.description !== skill.description ||
            match.content !== skill.content
          ) {
            Toast.Show({ title: 'The skill changed or is unavailable', variant: 'error' })
            refresh()

            return
          }

          const response = await Server.RequestAsync(
            'POST',
            `/api/experimental/session/${Server.EncodeUri(session.id)}/skill`,
            { id: skill.id, resume: true },
            options,
          )

          if (!response.ok && current()) Toast.Show({ title: `Could not activate ${skill.name}`, variant: 'error' })
        } catch {
          if (current()) Toast.Show({ title: `Could not activate ${skill.name}`, variant: 'error' })
        } finally {
          activating = false

          if (!disposed) changed.Fire()
        }
      },
    }
  }
}
