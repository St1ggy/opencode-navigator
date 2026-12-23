import { createMemo, createSignal, untrack } from 'solid-js'

import { EXECUTE_PAYLOADS, executePayloadContent } from './execute-payload'

import type { ExecutePayload } from './execute-payload'
import type { ExecuteRun } from './types'
import type { Accessor } from 'solid-js'

function initialTab(run: ExecuteRun): ExecutePayload {
  if (run.error !== undefined) return 'error'

  return run.output === undefined ? 'input' : 'output'
}

export function createExecuteInspector(run: Accessor<ExecuteRun>) {
  const initial = untrack(() => initialTab(run()))
  const [tab, setTab] = createSignal<ExecutePayload>(initial)
  const [raw, setRaw] = createSignal<Partial<Record<ExecutePayload, boolean>>>({})
  const [metadata, setMetadata] = createSignal(false)
  const positions = new Map<string, number>()
  const key = () => `${tab()}:${raw()[tab()] ? 'raw' : 'formatted'}`
  const canExpand = createMemo(
    () =>
      executePayloadContent(tab(), run()[tab()], false).text !== executePayloadContent(tab(), run()[tab()], true).text,
  )

  return {
    tab,
    setTab,
    raw: () => raw()[tab()] === true,
    canExpand,
    toggleRaw: () => {
      if (canExpand()) setRaw((current) => ({ ...current, [tab()]: !current[tab()] }))
    },
    metadata,
    toggleMetadata: () => setMetadata(!metadata()),
    key,
    content: createMemo(() => executePayloadContent(tab(), run()[tab()], raw()[tab()] === true)),
    move(delta: number) {
      setTab(EXECUTE_PAYLOADS[(EXECUTE_PAYLOADS.indexOf(tab()) + delta + 3) % 3])
    },
    position: (value: string) => positions.get(value) ?? 0,
    savePosition(value: string, top: number) {
      positions.set(value, Math.max(0, top))
    },
  }
}

export type ExecuteInspector = ReturnType<typeof createExecuteInspector>
