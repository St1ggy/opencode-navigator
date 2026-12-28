import { readRuneLimits } from './limits-rpc'
import { createRuneLimitsSchedule } from './limits-schedule'
import { runeLimitsTarget, sameRuneLimitsTarget } from './limits-target'
import { sameRuneSession } from './route'

import type { RuneLimitsPanel } from '../../features/provider-limits/rune'
import type { createRuneCodex } from './codex'
import type { RuneLimitsResult } from './limits-rpc'
import type { RuneLimitsTarget } from './limits-target'

type LimitsRead = { target: RuneLimitsTarget; result: RuneLimitsResult | { status: 'loading' }; absolute: Set<string> }

export function createRuneLimits(
  context: WindowContext,
  routed: () => Session | undefined,
  isFloating = () => false,
  defer = (read: () => Promise<void>) => task.defer(read),
  schedule = createRuneLimitsSchedule(),
  localRead?: ReturnType<typeof createRuneCodex>,
  settle = (run: () => void) => task.delay(0.5, run),
) {
  const { Composer, Layout, Models, Server, Servers, Sessions } = context.services
  const changed = context.CreateSignal()
  let observed = routed()
  let connected = true
  let disposed = false
  let active: LimitsRead | undefined
  let attempted: RuneLimitsTarget | undefined
  let queued: TaskHandle | undefined
  let clock: TaskHandle | undefined
  let accountChange: TaskHandle | undefined

  function isReady(session: Session) {
    return connected && Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')
  }

  function current() {
    if (disposed) return

    const session = routed()

    if (!session || !isReady(session) || !Composer.Active() || Composer.Directory() !== session.directory) return

    const target = runeLimitsTarget(session, Composer.Model())

    // On a route change the composer can briefly mix the new provider with
    // the previous session's model. Let the active catalog confirm the pair.
    if (target && Models.Get(target.model.providerID, target.model.modelID).modelName) return target
  }

  function stopClock() {
    schedule.cancel()
    clock?.cancel()
    clock = undefined
  }

  function clear() {
    accountChange?.cancel()
    accountChange = undefined
    queued?.cancel()
    queued = undefined
    active = undefined
    stopClock()
  }

  function invalidate() {
    if (!active && !queued) return

    clear()
    changed.Fire()
  }

  function resetRead() {
    attempted = undefined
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

    if (!sameRuneSession(observed, session)) {
      connected = true
      resetRead()
    }

    observed = session
  })
  Server.Connected.Connect((ready) => {
    if (ready === connected) return

    connected = ready
    resetRead()
  })
  Models.Changed.Connect(() => changed.Fire())
  context.Disposing.Connect(() => {
    disposed = true
    clear()
  })

  function accountChanged(event: ServerEvent, reload = false) {
    const session = routed()

    const directory = event.directory || (!reload && event.data?.eventLocation?.directory)

    if (
      session?.serverId !== event.serverId ||
      (typeof directory === 'string' && directory && directory !== session.directory)
    )
      return

    if (!reload && !accountChange) {
      invalidate()

      return
    }

    // Credential updates trigger a burst of integration and provider updates.
    // Hide stale values immediately, then read the settled selection once.
    clear()
    accountChange = settle(() => {
      accountChange = undefined
      resetRead()
    })
    changed.Fire()
  }

  Server.OnEvent('credential.', { server: '*' }).Connect((event) => accountChanged(event, true))
  Server.OnEvent('integration.updated', { server: '*' }).Connect(accountChanged)
  Server.OnEvent('provider.updated', { server: '*' }).Connect(accountChanged)

  async function refresh(target: RuneLimitsTarget, force: boolean) {
    if (!sameRuneLimitsTarget(target, current())) return

    const previous = active && sameRuneLimitsTarget(target, active.target) ? active : undefined

    if (previous?.result.status === 'loading') return

    const request: LimitsRead = { target, result: { status: 'loading' }, absolute: previous?.absolute ?? new Set() }

    accountChange?.cancel()
    accountChange = undefined
    queued?.cancel()
    queued = undefined
    attempted = target
    active = request
    stopClock()
    changed.Fire()
    const native = await readRuneLimits(Server, target, force, Models)
    const valid = () => active === request && sameRuneLimitsTarget(target, current())
    const result = localRead ? await localRead(target, native, valid, () => refresh(target, true)) : native

    if (active !== request) return

    if (!sameRuneLimitsTarget(target, current())) {
      invalidate()

      return
    }

    request.result = result
    changed.Fire()
    startClock()
  }

  function loadOnce(session: Session) {
    if (attempted || queued || accountChange || !isVisible(session)) return

    // Start the read outside render, after rechecking the live route and visibility.
    queued = defer(async () => {
      queued = undefined
      const target = current()

      if (target && isVisible(target.session)) await refresh(target, false)
    })
  }

  function panel(session: Session, interval?: number): RuneLimitsPanel {
    const target = current()

    // Composer.Model is tracked by this render but has no public change signal.
    // Retire the observed old target even if the user later selects it again.
    if (active && !sameRuneLimitsTarget(active.target, target)) clear()

    if (attempted && target && !sameRuneLimitsTarget(attempted, target)) attempted = undefined

    if (!isReady(session)) return { status: 'unavailable' }

    if (!target || !sameRuneSession(target.session, session)) return { status: 'no-model' }

    loadOnce(session)

    const matching = active

    if (
      matching?.result.status === 'ready' &&
      matching.result.snapshot.availability === 'ready' &&
      isVisible(session)
    ) {
      schedule.schedule(interval, () => {
        if (matching === active && isVisible(session) && sameRuneLimitsTarget(target, current()))
          void refresh(target, false)
      })
    } else schedule.cancel()

    return {
      status: matching?.result.status ?? (queued || accountChange ? 'loading' : 'idle'),
      snapshot: matching?.result.status === 'ready' ? matching.result.snapshot : undefined,
      link: matching?.result.status === 'ready' ? matching.result.link : undefined,
      pendingReset: matching?.result.status === 'ready' && matching.result.pendingReset,
      showCredits: (body) => {
        if (matching !== active || !sameRuneLimitsTarget(target, current()) || context.services.Dialog.AnyOpen()) return

        if (matching?.result.status === 'ready' && matching.result.reset) void matching.result.reset(body)
        else
          void context.services.Dialog.AlertAsync({
            title: 'Banked Resets',
            body: `${body}\n\nRead-only for this connection.`,
          })
      },
      refresh: () => refresh(target, true),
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
