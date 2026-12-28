import { readRuneSkills } from '../../entities/skill/rune'

import { catalogData } from './catalog-response'
import { sameRuneSession } from './route'

import type { createRuneCatalogPreferences } from './catalog-preferences'
import type { createRunePreferences } from './preferences'

export function createRuneSkillTrust(
  context: WindowContext,
  routed: () => Session | undefined,
  preferences: Pick<ReturnType<typeof createRunePreferences>, 'read'>,
  catalog: Pick<ReturnType<typeof createRuneCatalogPreferences>, 'save' | 'revision'>,
) {
  const { Servers, Server, Dialog, Toast } = context.services
  let busy = false
  const local = (session: Session) => session.serverId === 'local' && Servers.Endpoint?.('local')?.sameMachine === true

  async function paths() {
    const snapshot = await preferences.read()

    return new Set(snapshot.catalog.trustedSkills)
  }

  async function trusted(session: Session, location: string) {
    if (!local(session) || !sameRuneSession(session, routed()) || !/^(?:\/|[a-z]:[\\/])/i.test(location)) return false

    const saved = await paths()

    return local(session) && sameRuneSession(session, routed()) && saved.has(location)
  }

  async function manage(session: Session) {
    if (busy || Dialog.AnyOpen()) return

    const revision = catalog.revision()
    const current = () => sameRuneSession(session, routed()) && revision === catalog.revision()
    const sources = async () => {
      if (!local(session)) return []

      const result = await Server.RequestAsync(
        'GET',
        `/api/skill?location%5Bdirectory%5D=${Server.EncodeUri(session.directory)}`,
        undefined,
        { server: session.serverId },
      )

      return result.ok ? (readRuneSkills(catalogData(session, result.json)) ?? []) : []
    }

    busy = true
    try {
      const saved = await paths()
      const choices = new Map([...saved].map((location) => [location, 'Revoke']))

      const entries = await sources()

      for (const skill of entries) {
        if (skill.path && /^(?:\/|[a-z]:[\\/])/i.test(skill.path) && !saved.has(skill.path))
          choices.set(skill.path, `Trust ${skill.name}`)
      }

      if (!current()) return

      if (choices.size === 0) {
        await Dialog.AlertAsync({ title: 'Trusted Skills', body: 'No saved or eligible local Skill sources.' })

        return
      }

      const location = await Dialog.SelectAsync({
        title: 'Trusted Skills',
        body: 'Skip activation confirmation only for the exact local source. Remote and MCP Skills always require confirmation.',
        options: [...choices].map(([value, label]) => ({ value, label: `${label} (${value})` })),
      })

      if (!location || !choices.has(location) || !current()) return

      const skipped = !saved.has(location)
      const confirmed = await Dialog.ConfirmAsync({
        title: skipped ? 'Trust this Skill source?' : 'Restore activation confirmation?',
        body: `${location}\n\n${skipped ? 'Future activations from this path can resume the session without confirmation, even if the file changes.' : 'The next activation will ask for confirmation.'}`,
        confirmLabel: skipped ? 'Trust source' : 'Revoke trust',
        destructive: skipped,
      })

      if (!confirmed || !current()) return

      if (skipped) {
        const fresh = await sources()

        if (fresh.every((skill) => skill.path !== location)) throw new Error('Skill unavailable')
      }

      if (current() && (await catalog.save(session, { kind: 'skill-trust', location, skipped }, revision)))
        Toast.Show({ title: skipped ? 'Skill source trusted' : 'Skill trust revoked' })
    } catch {
      if (current()) Toast.Show({ title: 'Could not verify or save Skill trust.', variant: 'error' })
    } finally {
      busy = false
    }
  }

  return { trusted, manage }
}
