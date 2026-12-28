import { parsePortableSettings, serializePortableSettings } from '../../entities/preferences/presets'
import { renderRunePortableSettings } from '../../features/sidebar-settings/rune'

import { runeCodeModePlacement, runePresetDefaults } from './preset-defaults'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { createRunePreferences } from './preferences'
import type { createRunePresetLayout } from './preset-layout'

const dialogID = 'portable'

type View = {
  session: Session
  worktree?: string
  scope: 'global' | 'worktree'
  busy: boolean
  message?: string
  prefs?: Awaited<ReturnType<typeof runePresetDefaults>>
  preview?: {
    json: string
    skipped: string[]
    source: string
    expectedScope: string
    scope: View['scope']
    hasLayout: boolean
  }
}

export function createRunePortableSettings(
  context: WindowContext,
  ui: UiLibrary,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  layout: ReturnType<typeof createRunePresetLayout>,
) {
  const { Dialog, Layout, Sessions, System } = context.services
  const changed = context.CreateSignal()
  const editor = context.CreateEditor()
  let view: View | undefined
  const current = (target: View) => view === target && sameRuneSession(target.session, routed())
  const close = () => {
    view = undefined

    if (Dialog.IsOpen(dialogID)) Dialog.Close()
  }

  Sessions.RoutedChanged.Connect(() => {
    if (view && !current(view)) close()
  })
  context.Disposing.Connect(close)

  async function run(target: View, action: () => Promise<void>) {
    if (target.busy || !current(target)) return

    target.busy = true
    target.message = undefined
    changed.Fire()
    try {
      await action()
    } catch (error) {
      if (current(target)) target.message = error instanceof Error ? error.message : 'Portable settings unavailable.'
    } finally {
      target.busy = false

      if (current(target)) changed.Fire()
    }
  }

  async function read(target: View) {
    const saved = await preferences.read(target.worktree)
    const prefs = await runePresetDefaults(context, target.session, saved)

    if (current(target)) target.prefs = prefs
  }

  function review(target: View) {
    return run(target, async () => {
      const source = editor.Text()
      const saved = target.prefs?.saved

      if (!saved) return

      if (source.length > 1_000_000) throw new Error('Settings JSON is too large.')

      const { settings, unsupported } = parsePortableSettings(source)

      const scope = target.scope === 'worktree' ? saved.worktree : saved.global

      target.preview = {
        json: JSON.stringify(settings, undefined, 2),
        source,
        skipped: unsupported,
        expectedScope: scope?.revision ?? '{}',
        scope: target.scope,
        hasLayout: Boolean(settings.layout),
      }
      task.defer(() => {
        if (current(target) && target.preview) Layout.Focus('navigator-portable-back')
      })
    })
  }

  context.AddDialog({
    id: dialogID,
    title: 'Portable Navigator settings',
    size: 'large',
    onDismiss: () => {
      view = undefined
    },
    render() {
      const target = view

      if (!target || !current(target)) return null

      const prefs = target.prefs

      return renderRunePortableSettings(ui, {
        editor,
        busy: target.busy,
        ready: prefs !== undefined,
        worktree: Boolean(target.worktree),
        scope: target.scope,
        message: target.message ?? prefs?.warning,
        preview: target.preview,
        selectScope(scope) {
          if (!current(target) || target.busy || target.preview || (scope === 'worktree' && !target.worktree)) return

          target.scope = scope
          changed.Fire()
        },
        read: () =>
          void run(target, async () => {
            await read(target)

            if (current(target) && target.prefs) layout.reload(target.session, target.prefs.snapshot)
          }),
        review: () => void review(target),
        back() {
          if (target.busy) return

          target.preview = undefined
          target.message = undefined
          changed.Fire()
          task.defer(() => {
            if (current(target) && !target.preview) editor.Focus()
          })
        },
        copy() {
          if (!prefs || !current(target) || target.busy) return

          const local = target.scope === 'worktree'
          const states = { ...prefs.snapshot.global.states, ...(local && prefs.snapshot.worktree?.states) }

          System.CopyText(
            serializePortableSettings(layout.current(local, prefs.snapshot), states, {
              codeModePlacement: runeCodeModePlacement(prefs.snapshot, local),
              toolbarOverflow:
                (local && prefs.snapshot.worktree?.toolbarOverflow) || prefs.snapshot.global.toolbarOverflow || 'menu',
            }),
          )
          target.message = 'Portable settings copied.'
          changed.Fire()
        },
        apply: () =>
          void run(target, async () => {
            const { preview } = target
            const scope = target.scope === 'worktree' ? target.worktree : 'global'

            if (!preview || preview.scope !== target.scope || !scope || !prefs) return

            const { source, expectedScope } = preview

            await preferences.change({ kind: 'portable', scope, source, expectedScope })

            if (!current(target)) return

            target.preview = undefined
            await read(target)

            if (current(target) && target.prefs) {
              if (preview.hasLayout) layout.reload(target.session, target.prefs.snapshot, target.scope)
              else layout.setDefaults(target.session, target.prefs.snapshot)
            }

            target.message = 'Imported settings saved.'
          }),
        close,
      })
    },
  })

  return (session: Session) => {
    if (!sameRuneSession(session, routed()) || Dialog.AnyOpen()) return

    const worktree = runeLocalPreferenceScope(session, context.services.Servers)
    const target: View = { session, worktree, scope: worktree ? 'worktree' : 'global', busy: false }

    editor.SetText('')
    view = target
    Dialog.Open(dialogID)
    void run(target, async () => {
      await read(target)
      task.defer(() => {
        if (current(target) && target.prefs) editor.Focus()
      })
    })
  }
}
