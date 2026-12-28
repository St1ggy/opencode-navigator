import { readRuneSkills } from '../../entities/skill/rune'

import { catalogData } from './catalog-response'
import { sameRuneSession } from './route'

import type { RuneSkill } from '../../entities/skill/rune'
import type { RuneSkillsPanel } from '../../pages/navigator/rune'

export function createRuneSkills(
  context: WindowContext,
  routed: () => Session | undefined,
  remember?: (session: Session, location: string) => Promise<void>,
  trusted?: (session: Session, location: string) => Promise<boolean>,
) {
  const { Dialog, Server, Servers, Sessions, Toast } = context.services
  const changed = context.CreateSignal()
  let version = 0
  let epoch = 0
  let disposed = false
  let activating = false
  let lastRoute = routed()
  let snapshot: { target: Session; skills: RuneSkill[] } | undefined

  function refresh() {
    version++
    changed.Fire()
  }

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(lastRoute, next)) return

    lastRoute = next
    snapshot = undefined
    epoch++
    refresh()
  })
  Server.Connected.Connect(() => {
    snapshot = undefined
    epoch++
    refresh()
  })
  for (const prefix of ['config.updated', 'skill.updated', 'mcp.'])
    Server.OnEvent(prefix, { server: '*' }).Connect((event) => {
      const session = routed()

      if (!session || session.serverId !== event.serverId || (event.directory && event.directory !== session.directory))
        return

      if (prefix === 'skill.updated') epoch++

      refresh()
    })
  context.Disposing.Connect(() => {
    disposed = true
  })

  return function skillsPanel(session: Session): RuneSkillsPanel {
    const ready = Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')
    const path = `/api/skill?location%5Bdirectory%5D=${Server.EncodeUri(session.directory)}`
    const options = { server: session.serverId }
    const resource = ready ? Server.Resource(path, version, false, options) : undefined

    if (!ready || resource?.status === 'ready') {
      const rows = readRuneSkills(catalogData(session, resource?.json))

      snapshot = rows ? { target: session, skills: rows } : undefined
    }

    const skills = snapshot && sameRuneSession(snapshot.target, session) ? snapshot.skills : undefined
    const status = resource?.status === 'ready' && !skills ? 'error' : (resource?.status ?? 'unavailable')
    const writable = () => status === 'ready' && Server.IsLive() && Server.CanWrite()
    const capturedEpoch = epoch
    const current = () => !disposed && capturedEpoch === epoch && sameRuneSession(session, routed())

    return {
      status,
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
          const skip = skill.path && trusted && (await trusted(session, skill.path).catch(() => false))

          if (!current() || !writable()) return

          const confirmed =
            skip ||
            (await Dialog.ConfirmAsync({
              title: `Activate ${skill.name}?`,
              body: `${skill.description || 'No description'}\n\nSource: ${skill.path || 'Unavailable'}\n\nThe skill will resume the current session.`,
              confirmLabel: 'Activate Skill',
            }))

          if (!confirmed || !current() || !writable()) return

          const fresh = await Server.RequestAsync('GET', path, undefined, options)

          if (!current() || !writable()) return

          const matches =
            fresh.ok && readRuneSkills(catalogData(session, fresh.json))?.filter((entry) => entry.id === skill.id)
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

          if (skip && skill.path && trusted && !(await trusted(session, skill.path))) return

          if (!current() || !writable()) return

          const response = await Server.RequestAsync(
            'POST',
            `/api/experimental/session/${Server.EncodeUri(session.id)}/skill`,
            { id: skill.id, resume: true },
            options,
          )

          if (!current()) return

          if (!response.ok) Toast.Show({ title: `Could not activate ${skill.name}`, variant: 'error' })
          else if (skill.path) await remember?.(session, skill.path)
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
