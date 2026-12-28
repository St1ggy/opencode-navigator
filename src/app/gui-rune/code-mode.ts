import { executeActivity, executeRunsFromMessages } from '../../features/code-mode/activity'
import { renderRuneExecuteDetails } from '../../features/code-mode/rune'
import { createRuneScrollViews } from '../../shared/ui/rune'

import { visitRuneMessagePages } from './message-pages'
import { sameRuneSession } from './route'

import type { ExecutePayload, ExecuteRun } from '../../features/code-mode/activity'
import type { RuneCodeMode } from '../../features/code-mode/rune'
import type { RuneMessageSource } from './message-source'

const dialogID = 'execute-details'

export function createRuneCodeMode(
  context: WindowContext,
  ui: UiLibrary,
  routed: () => Session | undefined,
  messages: RuneMessageSource,
) {
  const { Dialog, Server, Sessions } = context.services
  const changed = context.CreateSignal()
  let last = routed()
  let pages = 1
  let activityTab: 'active' | 'recent' | undefined
  let expanded = false
  let clock: TaskHandle | undefined
  let selected: string | undefined
  let tab: ExecutePayload = 'input'
  const raw = new Set<ExecutePayload>()
  const scroll = createRuneScrollViews()

  function clearSelection() {
    scroll.clear()
    selected = undefined
    raw.clear()
  }

  function close() {
    clearSelection()

    if (Dialog.IsOpen(dialogID)) Dialog.Close()
  }

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(last, next)) return

    last = next
    pages = 1
    activityTab = undefined
    expanded = false
    clock?.cancel()
    clock = undefined
    close()
  })
  context.Disposing.Connect(() => clock?.cancel())
  Server.Connected.Connect(close)

  function readRuns(session: Session): Pick<RuneCodeMode, 'status' | 'runs'> {
    const snapshot = messages.snapshot(session)

    if (!snapshot) return { status: 'unavailable', runs: [] }

    const entries: unknown[] = []
    const status = visitRuneMessagePages(snapshot.read, snapshot.path, pages, (visible) => {
      entries.push(...visible)

      return false
    })

    return { status, runs: status === 'error' ? [] : executeRunsFromMessages(entries) }
  }

  function open(run: ExecuteRun) {
    selected = run.id
    scroll.clear()
    tab = 'input'

    if (run.error !== undefined) tab = 'error'
    else if (run.output !== undefined) tab = 'output'

    raw.clear()
    Dialog.Open(dialogID)
  }

  context.AddDialog({
    id: dialogID,
    title: 'Execute details',
    size: 'large',
    onDismiss: clearSelection,
    render: () => {
      const session = routed()
      const snapshot = session && selected ? readRuns(session) : undefined
      const run = snapshot?.runs.find((item) => item.id === selected)

      if (!run)
        return ui.col({ pad: 12, gap: 8 }, [
          ui.text(snapshot?.status === 'loading' ? 'Updating Execute activity…' : 'This run is unavailable.'),
          ui.button({ key: 'execute-close', text: 'Close', label: 'Close Execute details', onPress: close }),
        ])

      return renderRuneExecuteDetails(ui, run, {
        scroll,
        tab,
        raw: raw.has(tab),
        setTab: (value) => {
          tab = value
          changed.Fire()
        },
        toggleRaw: () => {
          if (!raw.delete(tab)) raw.add(tab)

          changed.Fire()
        },
        close,
      })
    },
  })

  let previousLimit: number | undefined

  return function codeModePanel(session: Session, limit?: number): RuneCodeMode {
    const snapshot = readRuns(session)

    if (previousLimit !== limit) expanded = false

    previousLimit = limit
    const activity = executeActivity(snapshot.runs, activityTab, expanded, limit)

    if (!clock && activity.tab === 'active' && activity.counts.active > 0)
      clock = task.delay(1, () => {
        clock = undefined

        if (sameRuneSession(session, routed())) changed.Fire()
      })

    return {
      ...snapshot,
      activity,
      select(value) {
        if (!sameRuneSession(session, routed())) return

        activityTab = value
        changed.Fire()
      },
      toggleAll() {
        if (!sameRuneSession(session, routed())) return

        expanded = !expanded
        changed.Fire()
      },
      refresh: () => {
        if (sameRuneSession(session, routed())) messages.refresh()
      },
      more: () => {
        if (!sameRuneSession(session, routed())) return

        pages++
        changed.Fire()
      },
      open: (id) => {
        if (!sameRuneSession(session, routed()) || Dialog.AnyOpen()) return

        const run = readRuns(session).runs.find((candidate) => candidate.id === id)

        if (run) open(run)
      },
    }
  }
}
