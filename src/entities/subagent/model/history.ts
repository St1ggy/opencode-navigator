import { createSignal } from 'solid-js'

import { createSubagentHistoryState } from './history-state'

export type { SubagentError, SubagentRun } from './history-state'

export function createSubagentHistory({ now = Date.now }: { now?: () => number } = {}) {
  const [revision, setRevision] = createSignal(0)

  return createSubagentHistoryState({ now, changed: () => setRevision((value) => value + 1), track: revision })
}
