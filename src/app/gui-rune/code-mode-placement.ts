import { renderRuneCodeModePlacement } from '../../features/sidebar-settings/rune'

import { runeCodeModePlacement, runePresetDefaults } from './preset-defaults'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { PluginSettings } from '../../shared/config'
import type { createRunePreferences } from './preferences'
import type { createRunePresetLayout } from './preset-layout'

type Scope = 'global' | 'worktree'
type Placement = PluginSettings['codeModePlacement']
type View = {
  session: Session
  worktree?: string
  scope: Scope
  busy: boolean
  message?: string
  prefs?: Awaited<ReturnType<typeof runePresetDefaults>>
  drafts: Partial<Record<Scope, Placement>>
}
const dialogID = 'code-mode-placement'

export function createRuneCodeModePlacement(
  context: WindowContext,
  ui: UiLibrary,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  layout: ReturnType<typeof createRunePresetLayout>,
) {
  const { Dialog, Server, Sessions } = context.services
  const changed = context.CreateSignal()
  let view: View | undefined
  const current = (target: View) => view === target && sameRuneSession(target.session, routed())
  const close = () => {
    view = undefined

    if (Dialog.IsOpen(dialogID)) Dialog.Close()
  }

  Sessions.RoutedChanged.Connect(() => {
    if (view && !current(view)) close()
  })
  Server.Connected.Connect(close)
  context.Disposing.Connect(close)

  async function run(target: View, action: () => Promise<void>) {
    if (!current(target) || target.busy) return

    target.busy = true
    target.message = undefined
    changed.Fire()
    try {
      await action()
    } catch (error) {
      if (current(target)) target.message = error instanceof Error ? error.message : 'Code Mode settings unavailable.'
    } finally {
      target.busy = false

      if (current(target)) changed.Fire()
    }
  }

  async function read(target: View) {
    return runePresetDefaults(context, target.session, await preferences.read(target.worktree))
  }

  async function refresh(target: View) {
    const prefs = await read(target)

    if (!current(target)) return

    target.prefs = prefs
    layout.setDefaults(target.session, prefs.snapshot)
  }

  async function save(target: View, scope: Scope, value: Placement) {
    const key = scope === 'global' ? 'global' : target.worktree

    if (!key || !target.prefs) return

    const expectedScope = target.prefs.saved[scope]?.revision ?? '{}'
    const fresh = await preferences.read(target.worktree)

    if (!current(target)) return

    if ((fresh[scope]?.revision ?? '{}') !== expectedScope)
      throw new Error('Settings changed. Reload before saving Code Mode placement.')

    await preferences.change({ kind: 'code-mode-placement', scope: key, expectedScope, value })

    if (!current(target)) return

    delete target.drafts[scope]
    target.prefs = undefined
    await refresh(target).catch(() => {
      throw new Error('Placement was saved, but could not be refreshed. Reload to continue.')
    })
    target.message = `Code Mode placement saved for ${scope === 'global' ? 'Global' : 'Worktree'}.`
  }

  context.AddDialog({
    id: dialogID,
    title: 'Code Mode activity',
    onDismiss: () => {
      view = undefined
    },
    render() {
      const target = view

      if (!target || !current(target)) return null

      const { scope } = target
      const base = target.prefs && runeCodeModePlacement(target.prefs.snapshot, scope === 'worktree')
      const value = target.drafts[scope]

      return renderRuneCodeModePlacement(ui, {
        scope,
        worktree: Boolean(target.worktree),
        value: base && (value ?? base),
        busy: target.busy,
        dirty: Boolean(base && value && value !== base),
        message: target.message ?? target.prefs?.warning,
        selectScope(next) {
          if (!current(target) || target.busy || (next === 'worktree' && !target.worktree)) return

          target.scope = next
          target.message = undefined
          changed.Fire()
        },
        selectPlacement(next) {
          if (!current(target) || target.busy || scope !== target.scope) return

          target.drafts[scope] = next === base ? undefined : next
          changed.Fire()
        },
        reload: () => void run(target, () => refresh(target)),
        save: () => {
          if (scope === target.scope && value && value !== base) void run(target, () => save(target, scope, value))
        },
        cancel: () => {
          if (!target.busy) close()
        },
      })
    },
  })

  return (session: Session) => {
    if (!sameRuneSession(session, routed()) || Dialog.AnyOpen()) return

    const worktree = runeLocalPreferenceScope(session, context.services.Servers)
    const target: View = { session, worktree, scope: worktree ? 'worktree' : 'global', busy: false, drafts: {} }

    view = target
    Dialog.Open(dialogID)
    void run(target, () => refresh(target))
  }
}
