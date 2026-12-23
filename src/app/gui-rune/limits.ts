import { readRuneLimits } from './limits-rpc'
import { runeLimitsTarget, sameRuneLimitsTarget } from './limits-target'
import { sameRuneSession } from './route'

import type { RuneLimitsPanel } from '../../features/provider-limits/rune'
import type { RuneLimitsResult } from './limits-rpc'
import type { RuneLimitsTarget } from './limits-target'

type LimitsRead = { target: RuneLimitsTarget; result: RuneLimitsResult | { status: 'loading' }; absolute: Set<string> }

export function createRuneLimits(context: WindowContext, routed: () => Session | undefined, isFloating = () => false) {
  const { Composer, Layout, Server, Servers, Sessions } = context.services
  const changed = context.CreateSignal()
  let observed = routed()
  let disposed = false
  let active: LimitsRead | undefined
  let clock: TaskHandle | undefined

  function isReady(session: Session) {
    return Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')
  }

  function current() {
    if (disposed) return

    const session = routed()

    if (session && isReady(session) && Composer.Active() && Composer.Directory() === session.directory)
      return runeLimitsTarget(session, Composer.Model())
  }

  function stopClock() {
    clock?.cancel()
    clock = undefined
  }

  function clear() {
    active = undefined
    stopClock()
  }

  function invalidate() {
    if (!active) return

    clear()
    changed.Fire()
  }

  function isVisible(session: Session) {
    return isFloating() || Layout.PanelState('navigator', session.id) === 'visible'
  }

  function startClock() {
    if (clock || active?.result.status !== 'ready' || !sameRuneLimitsTarget(active.target, current())) return

    const { session } = active.target

    if (!isVisible(session)) return

    const now = Date.now() / 1000

    if (active.result.snapshot.windows.every((window) => window.resetsAt === undefined || window.resetsAt <= now))
      return

    clock = task.delay(5, () => {
      clock = undefined

      if (!isVisible(session)) return

      changed.Fire()
      startClock()
    })
  }

  Sessions.RoutedChanged.Connect(() => {
    const session = routed()

    if (!sameRuneSession(observed, session)) invalidate()

    observed = session
  })
  Server.Connected.Connect(invalidate)
  context.Disposing.Connect(() => {
    disposed = true
    clear()
  })

  function accountChanged(event: ServerEvent) {
    const session = routed()

    if (session?.serverId === event.serverId && (!event.directory || event.directory === session.directory))
      invalidate()
  }

  Server.OnEvent('credential.', { server: '*' }).Connect(accountChanged)
  Server.OnEvent('integration.updated', { server: '*' }).Connect(accountChanged)
  Server.OnEvent('provider.updated', { server: '*' }).Connect(accountChanged)

  async function refresh(target: RuneLimitsTarget) {
    if (!sameRuneLimitsTarget(target, current())) return

    const previous = active && sameRuneLimitsTarget(target, active.target) ? active : undefined

    if (previous?.result.status === 'loading') return

    const request: LimitsRead = { target, result: { status: 'loading' }, absolute: previous?.absolute ?? new Set() }

    active = request
    stopClock()
    changed.Fire()
    const result = await readRuneLimits(Server, target)

    if (active !== request) return

    if (!sameRuneLimitsTarget(target, current())) {
      invalidate()

      return
    }

    request.result = result
    changed.Fire()
    startClock()
  }

  function panel(session: Session): RuneLimitsPanel {
    const target = current()

    // Composer.Model is tracked by this render but has no public change signal.
    // Retire the observed old target even if the user later selects it again.
    if (active && !sameRuneLimitsTarget(active.target, target)) clear()

    if (!isReady(session)) return { status: 'unavailable' }

    if (!target || !sameRuneSession(target.session, session)) return { status: 'no-model' }

    const matching = active

    return {
      status: matching?.result.status ?? 'idle',
      snapshot: matching?.result.status === 'ready' ? matching.result.snapshot : undefined,
      refresh: () => refresh(target),
      absolute: matching?.absolute,
      toggleReset: (id) => {
        if (!matching || matching !== active || !sameRuneLimitsTarget(target, current())) return

        if (!matching.absolute.delete(id)) matching.absolute.add(id)

        changed.Fire()
      },
    }
  }

  return { panel, startClock, stopClock }
}
