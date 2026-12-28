import { DEFAULT_SECTION_EXPANSION, SIDEBAR_SECTIONS, parseSectionVisibility } from '../../shared/config'
import { layoutPresetPreview } from '../../shared/lib/preset-preview'

import { runePresetDefaults } from './preset-defaults'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { SectionLayoutDefault, SidebarSection } from '../../shared/config'
import type { RunePresetSnapshot } from '../rune-preferences-helper/contract'
import type { createRunePreferences } from './preferences'

const defaultLayout = {
  sections: parseSectionVisibility(undefined),
  expanded: { ...DEFAULT_SECTION_EXPANSION },
  order: [...SIDEBAR_SECTIONS],
}

function workspaceKey(session: Session) {
  return JSON.stringify([session.serverId, session.directory])
}

export function createRunePresetLayout(
  context: WindowContext,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
) {
  const changed = context.CreateSignal()
  let target = routed()
  let saved: RunePresetSnapshot | undefined
  let globalOverride: SectionLayoutDefault | undefined
  const overrides = new Map<string, SectionLayoutDefault>()
  let started = false
  let settled = false
  let generation = 0
  const current = (worktree = true, snapshot = saved) => {
    let result = defaultLayout
    const layers = [
      snapshot?.global.layout,
      globalOverride,
      worktree && snapshot?.worktree?.layout,
      worktree && target && overrides.get(workspaceKey(target)),
    ]

    for (const layer of layers) if (layer) result = layoutPresetPreview(result, layer).next

    return result
  }

  function invalidate() {
    saved = undefined
    started = false
    settled = false
    generation++
    changed.Fire()
  }

  context.services.Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(target, next)) return

    target = next
    invalidate()
  })
  context.services.Server.Connected.Connect(invalidate)
  context.Disposing.Connect(() => {
    generation++
  })

  function setDefaults(session: Session, snapshot: RunePresetSnapshot) {
    if (!sameRuneSession(session, routed())) return

    generation++
    saved = snapshot
    settled = true
    changed.Fire()
  }

  function loadVisible(session: Session) {
    if (started) return

    started = true
    const revision = generation
    const currentTarget = () => revision === generation && sameRuneSession(session, routed())

    task.defer(async () => {
      if (!currentTarget()) return

      try {
        const privateSnapshot = await preferences.read(runeLocalPreferenceScope(session, context.services.Servers))
        const { snapshot } = await runePresetDefaults(context, session, privateSnapshot)

        if (currentTarget()) setDefaults(session, snapshot)
      } catch {
        // Keep the panel usable; the presets menu exposes the failure and Refresh.
        if (currentTarget()) {
          settled = true
          changed.Fire()
        }
      }
    })
  }

  function apply(session: Session, value: SectionLayoutDefault, worktree = true) {
    if (!sameRuneSession(session, routed())) return

    const key = workspaceKey(session)
    const previous = worktree ? overrides.get(key) : globalOverride
    const next = {
      sections: { ...previous?.sections, ...value.sections },
      expanded: { ...previous?.expanded, ...value.expanded },
      order: value.order ?? previous?.order,
    }

    if (worktree) overrides.set(key, next)
    else globalOverride = next

    changed.Fire()
  }

  return {
    current,
    snapshot: () => saved,
    settled: () => settled,
    setDefaults,
    reload(session: Session, snapshot: RunePresetSnapshot, scope?: 'global' | 'worktree') {
      if (!sameRuneSession(session, routed())) return

      if (scope !== 'global') overrides.delete(workspaceKey(session))

      if (scope !== 'worktree') globalOverride = undefined

      setDefaults(session, snapshot)
    },
    loadVisible,
    apply,
    panel: (session: Session) => ({
      ...current(),
      setExpanded(id: SidebarSection, open: boolean) {
        apply(session, { sections: {}, expanded: { [id]: open } })
      },
    }),
  }
}
