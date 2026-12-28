import { balanceSnapshot } from './balance-parsers'
import { object } from './native-values'

import type { ProviderQuotaSnapshot, QuotaBalance, QuotaWindow } from '../../../entities/provider-limit'
import type { NativeQuotaRequest } from './native-context'

export function connectionQuota(
  input: NativeQuotaRequest,
  windows: QuotaWindow[],
  balances: QuotaBalance[],
  unavailable: string,
): ProviderQuotaSnapshot {
  const ready = windows.length > 0 || balances.length > 0

  return {
    ...balanceSnapshot(input.model, input.provider.name, balances),
    connectionID: input.connectionID,
    windows,
    availability: ready ? 'ready' : 'unavailable',
    message: ready ? undefined : unavailable,
  }
}

export function resetSeconds(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value)) return

  const time = Date.parse(value)

  return Number.isFinite(time) ? time / 1000 : undefined
}

export function chutesQuota(input: NativeQuotaRequest, body: Record<string, unknown>) {
  const windows: QuotaWindow[] = []

  if (body.subscription === true) {
    for (const period of ['four_hour', 'monthly']) {
      const { cap, remaining, reset_at: reset, uncapped } = object(body[period])

      if (
        uncapped === true ||
        typeof cap !== 'number' ||
        !Number.isFinite(cap) ||
        cap <= 0 ||
        typeof remaining !== 'number' ||
        !Number.isFinite(remaining) ||
        remaining < 0 ||
        remaining > cap
      )
        continue

      const percent = (remaining / cap) * 100

      windows.push({
        id: `chutes-${period}`,
        label: period === 'four_hour' ? '4-hour subscription' : 'Monthly subscription',
        kind: 'subscription',
        scope: 'connection',
        unit: '%',
        remaining: percent,
        used: 100 - percent,
        resetsAt: resetSeconds(reset),
        ...(period === 'four_hour' && { durationMinutes: 240 }),
      })
    }
  }

  return connectionQuota(
    input,
    windows,
    [],
    body.subscription === false
      ? 'No subscription is active on this Chutes connection.'
      : 'Chutes did not report a finite subscription allowance.',
  )
}
