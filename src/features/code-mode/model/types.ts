import type { ExecuteRun } from './execute-runs'
import type { RoutingEntry } from './routing'

export type { ExecuteRun } from './execute-runs'

export type CodeModeTarget = {
  key: string
  sessionID: string
  directory: string
}

export type { RoutingEntry, RoutingState } from './routing'

export type RoutingPreview = {
  connection: object
  target: CodeModeTarget
  server: string
  path: string
  mode: 'code' | 'direct'
  before: string
  after: string
}

export type CodeModeSource = {
  identity?(): object
  supported: boolean
  reason?: string
  routingUnavailable?(): string | undefined
  runs(): ExecuteRun[]
  refresh(signal: AbortSignal): Promise<void>
  entries(signal: AbortSignal): Promise<RoutingEntry[]>
  read(path: string, signal: AbortSignal): Promise<string>
  write(path: string, text: string, signal: AbortSignal): Promise<void>
  current(): boolean
  subscribe(listener: (kind: 'activity' | 'configuration') => void): () => void
}

export type CodeModeController = ReturnType<typeof createCodeModeController>

import type { createCodeModeController } from './controller'
