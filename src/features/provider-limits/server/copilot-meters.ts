import { resetSeconds } from './connection-quotas'
import { object } from './native-values'

import type { QuotaWindow } from '../../../entities/provider-limit'

// Older SDKs only return quotaSnapshots. An empty modern response is a cache
// miss, not permission to substitute a stale monthly snapshot.
export function copilotMeters(quota: unknown, modelID: string) {
  const { meters, details } = object(quota)

  if (meters === undefined) return

  const windows: QuotaWindow[] = []

  if (!Array.isArray(meters) || object(details).provider !== 'copilot') return windows

  for (const item of meters) {
    const { id, percentRemaining, windowDuration, windowDisplayName, resetsAt } = object(item)

    if (
      id !== 'premium_interactions' ||
      typeof percentRemaining !== 'number' ||
      !Number.isFinite(percentRemaining) ||
      percentRemaining < 0 ||
      percentRemaining > 100
    )
      continue

    const period = typeof windowDuration === 'string' ? windowDuration : ''
    const label = typeof windowDisplayName === 'string' ? windowDisplayName : period
    const duration = new Map([
      ['PT5H', 300],
      ['P1W', 10_080],
      ['P7D', 10_080],
    ]).get(period)
    const key = `copilot-premium:${period || label}`

    if (windows.some((window) => window.id === key)) continue

    windows.push({
      id: key,
      label: label ? `Premium allowance · ${label}` : 'Premium allowance',
      kind: 'subscription',
      unit: '%',
      modelID,
      remaining: percentRemaining,
      used: 100 - percentRemaining,
      resetsAt: resetSeconds(resetsAt),
      durationMinutes: duration,
    })
  }

  return windows
}
