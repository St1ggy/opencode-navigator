import { clampMiniWindow, defaultMiniWindow } from '../../pages/navigator/geometry'

import { sameRuneSession } from './route'

import type { MiniWindowRect, Viewport } from '../../pages/navigator/geometry'
import type { RuneFloatHandle, RuneMiniWindow } from '../../pages/navigator/rune'

function adjusted(rect: MiniWindowRect, handle: RuneFloatHandle, x: number, y: number) {
  return handle === 'move'
    ? { ...rect, x: rect.x + x, y: rect.y + y }
    : { ...rect, width: rect.width + x, height: rect.height + y }
}

export function createRuneMiniWindow(context: WindowContext, routed: () => Session | undefined) {
  const { Dialog, Layout, Sessions } = context.services
  const changed = context.CreateSignal()
  let viewport: Viewport | undefined
  let rect: MiniWindowRect | undefined
  let floating = false
  let redock: TaskHandle | undefined
  let drag: { handle: RuneFloatHandle; origin: MiniWindowRect } | undefined

  const canFloat = () => viewport !== undefined && !Layout.Narrow()
  const showing = () => floating && canFloat() && routed() !== undefined

  Sessions.RoutedChanged.Connect(() => {
    drag = undefined
    redock?.cancel()
    redock = undefined
  })
  context.Disposing.Connect(() => redock?.cancel())

  function show(session: Session) {
    if (!canFloat() || Dialog.AnyOpen() || !sameRuneSession(session, routed())) return

    floating = true
    Layout.HidePanel('navigator', { sessionId: session.id })
    changed.Fire()
  }

  function dock(session: Session) {
    if (!sameRuneSession(session, routed())) return

    floating = false
    drag = undefined
    Layout.OpenPanel('navigator', { sessionId: session.id })
    changed.Fire()
  }

  function overlay(slot: WindowOverlaySlotProps): { session: Session; panel: RuneMiniWindow } | undefined {
    const { width, height, sessionId, directory } = slot

    viewport =
      typeof width === 'number' &&
      Number.isFinite(width) &&
      width >= 304 &&
      typeof height === 'number' &&
      Number.isFinite(height) &&
      height >= 224
        ? { width, height }
        : undefined

    // The routed session uses the same server scope as requests. The overlay's
    // server string is a window key and can differ for the local sidecar.
    const session = routed()

    if (!floating || !session || session.id !== sessionId || session.directory !== directory) return

    if (Dialog.AnyOpen()) {
      drag = undefined

      return
    }

    if (!viewport || !canFloat()) {
      // Reopen the native drawer outside the overlay render, after layout has
      // settled. Keep the action scoped to the session that requested it.
      redock ??= task.defer(() => {
        redock = undefined

        if (floating && !canFloat() && !Dialog.AnyOpen()) dock(session)
      })

      return
    }

    const visibleRect = clampMiniWindow(rect ?? defaultMiniWindow(viewport), viewport)

    function setRect(next: MiniWindowRect) {
      if (!viewport || !showing() || Dialog.AnyOpen() || !sameRuneSession(session, routed())) return

      rect = clampMiniWindow(next, viewport)
      changed.Fire()
    }

    return {
      session,
      panel: {
        rect: visibleRect,
        drag: (handle, { phase, dx, dy }) => {
          if (phase === 'down') drag = { handle, origin: visibleRect }
          else if (phase === 'up') drag = undefined
          else if (drag?.handle === handle && typeof dx === 'number' && typeof dy === 'number')
            setRect(adjusted(drag.origin, handle, dx, dy))
        },
        nudge: (handle, x, y) => setRect(adjusted(visibleRect, handle, x, y)),
        reset: () => {
          if (viewport) setRect(defaultMiniWindow(viewport))
        },
        dock: () => dock(session),
      },
    }
  }

  function settings(session: Session) {
    const active = showing()

    return {
      active,
      canFloat: canFloat(),
      change() {
        if (Dialog.AnyOpen() || active !== showing()) return

        if (active) dock(session)
        else show(session)
      },
      reset() {
        if (!sameRuneSession(session, routed()) || Dialog.AnyOpen()) return

        drag = undefined
        rect = undefined
        changed.Fire()
      },
    }
  }

  return { canFloat, showing, show, dock, overlay, settings }
}
