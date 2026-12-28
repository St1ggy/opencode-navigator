import { runePresetDefaults } from './preset-defaults'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { RuneBookmark, RunePresetChange } from '../rune-preferences-helper/contract'
import type { createRunePreferences } from './preferences'
import type { createRunePresetLayout } from './preset-layout'

export function createRuneCatalogPreferences(
  context: WindowContext,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  layout: ReturnType<typeof createRunePresetLayout>,
) {
  const changed = context.CreateSignal()
  let pending = false
  let disposed = false
  let generation = 0
  let lastSession = routed()

  context.services.Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(lastSession, next)) return

    lastSession = next
    generation++
  })
  context.services.Server.Connected.Connect(() => {
    generation++
  })
  context.Disposing.Connect(() => {
    disposed = true
    generation++
  })

  async function save(session: Session, change: RunePresetChange, revision = generation): Promise<boolean> {
    const current = () => !disposed && generation === revision && sameRuneSession(session, routed())

    if (!current()) return false

    await preferences.change(change)

    if (!current()) return false

    const local = await preferences.read(runeLocalPreferenceScope(session, context.services.Servers))
    const next = await runePresetDefaults(context, session, local)

    if (!current()) return false

    layout.setDefaults(session, next.snapshot)

    return true
  }

  function bookmark(session: Session, item: RuneBookmark) {
    const snapshot = layout.snapshot()

    if (!snapshot) return

    const { skills, mcp, actions } = snapshot.catalog
    let active: boolean

    switch (item.kind) {
      case 'skill': {
        active = skills.includes(item.key)
        break
      }

      case 'mcp': {
        active = mcp.includes(item.key)
        break
      }

      case 'action': {
        active = actions.includes(item.key)
        break
      }
    }

    const revision = generation
    const current = () => !disposed && generation === revision && sameRuneSession(session, routed())

    return {
      active,
      pending,
      async toggle() {
        if (pending || !current()) return

        pending = true
        changed.Fire()
        try {
          await save(session, { kind: 'bookmark', item, favorite: !active }, revision)
        } catch {
          if (current()) context.services.Toast.Show({ title: 'Could not save the bookmark', variant: 'error' })
        } finally {
          pending = false

          if (!disposed) changed.Fire()
        }
      },
    }
  }

  return { bookmark, revision: () => generation, save }
}
