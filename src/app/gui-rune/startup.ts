import { version } from '../../../package.json'
import { changesSince } from '../../entities/navigator-release/model'
import { renderRuneGuide } from '../../features/sidebar-settings/rune'

import { sameRuneSession } from './route'

import type { createRunePreferences } from './preferences'

declare const __NAVIGATOR_CHANGELOG__: string

export function createRuneStartup(
  context: WindowContext,
  ui: UiLibrary,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  sections: (session: Session) => void,
) {
  const { Dialog, Sessions, Toast } = context.services
  const changed = context.CreateSignal()
  const id = 'navigator-guide'
  let step = 0
  let target: Session | undefined
  let started = false
  let disposed = false
  let pending: TaskHandle | undefined

  function close() {
    target = undefined

    if (Dialog.IsOpen(id)) Dialog.Close()
  }

  function guide(session: Session) {
    if (disposed || Dialog.AnyOpen() || !sameRuneSession(session, routed())) return

    step = 0
    target = session
    Dialog.Open(id)
  }

  context.AddDialog({
    id,
    title: 'Navigator guide',
    size: 'large',
    onDismiss: () => {
      target = undefined
    },
    render() {
      const session = target

      if (!session) return null

      return renderRuneGuide(
        ui,
        step,
        (next) => {
          step = Math.max(0, Math.min(next, 6))
          changed.Fire()
        },
        () => {
          close()
          task.defer(() => {
            if (!disposed && sameRuneSession(session, routed())) sections(session)
          })
        },
        close,
      )
    },
  })
  Sessions.RoutedChanged.Connect(() => {
    if (target && !sameRuneSession(target, routed())) close()
  })
  context.Disposing.Connect(() => {
    disposed = true
    pending?.cancel()
  })

  function present(first: boolean, previous?: string) {
    if (disposed) return

    const session = routed()

    if (!session || Dialog.AnyOpen()) {
      pending = task.delay(0.25, () => present(first, previous))

      return
    }

    if (first) {
      guide(session)

      if (previous) pending = task.delay(0.25, () => present(false, previous))

      return
    }

    if (!previous) return

    const entries = changesSince(__NAVIGATOR_CHANGELOG__, previous, version)

    if (entries.length > 0)
      void Dialog.AlertAsync({
        title: `Navigator ${previous} → ${version}`,
        body: entries
          .map((entry) => [entry.version, ...entry.changes.map((change) => `• ${change}`)].join('\n'))
          .join('\n\n'),
      })
  }

  function start() {
    if (started || disposed) return

    started = true
    task.defer(async () => {
      if (disposed) return

      try {
        const { first, previous } = await preferences.startup()

        if (first || previous) present(first, previous)
      } catch {
        if (!disposed)
          Toast.Show({ title: 'Startup notes unavailable. Open the guide or changelog in About.', variant: 'error' })
      }
    })
  }

  return { start, guide }
}
