import { executeCodeReferences } from './code-references'

import type { ExecuteCodeReferences } from './code-references'
import type { ExecuteRun } from './execute-runs'

export function executeReferenceLabel(input: unknown, arrow = '→') {
  const references = executeCodeReferences(input)

  return {
    ...references,
    title:
      references.items
        .map((item) => (item.namespace ? `${item.namespace} ${arrow} ${item.method}` : item.method))
        .join(' · ') || 'MCP / method not identified',
  }
}

export function executeRunTime(run: ExecuteRun) {
  const date = new Date(run.created)

  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleTimeString(undefined, { hour12: false })
}

export function executeRunIdentity(run: ExecuteRun) {
  return `…${run.id.slice(-10)}`
}

export function executeRunCaption(run: ExecuteRun, references: ExecuteCodeReferences) {
  return `${references.items.length > 0 ? 'In code · ' : ''}${run.status}`
}

export function executeDuration(run: ExecuteRun, now: number) {
  const start = run.started
  const end = run.completed ?? (run.status === 'running' || run.status === 'streaming' ? now : undefined)

  if (start === undefined || end === undefined || !Number.isFinite(start) || !Number.isFinite(end) || end < start)
    return 'Duration unavailable'

  return `${((end - start) / 1000).toFixed(1)}s`
}

export function executeTimestamp(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return 'Not exposed by this host.'

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? 'Invalid host timestamp.' : date.toISOString()
}
