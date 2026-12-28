import { connectionQuota, resetSeconds } from './connection-quotas'
import { balance, number, object } from './native-values'

import type { QuotaWindow } from '../../../entities/provider-limit'
import type { NativeQuotaRequest } from './native-context'

export function ollamaCloudQuota(input: NativeQuotaRequest, body: Record<string, unknown>) {
  const included = object(body.included)
  const balances = [
    ...balance('ollama-included', 'Included', included.balance_usd, 'USD'),
    ...balance('ollama-purchased', 'Purchased', object(body.purchased).balance_usd, 'USD'),
  ]
  const windows: QuotaWindow[] = []
  const total = number(included.allowance_usd)
  const remaining = number(included.balance_usd)

  if (total !== undefined && total > 0 && remaining !== undefined && remaining >= 0 && remaining <= total) {
    const period = object(included.period)
    const start = resetSeconds(period.from)
    const end = resetSeconds(period.until)
    const valid = end !== undefined && (start === undefined || start < end)

    windows.push({
      id: 'ollama-monthly',
      label: 'Monthly included credits',
      kind: 'subscription',
      scope: 'connection',
      unit: 'USD',
      remaining,
      total,
      used: total - remaining,
      resetsAt: valid ? end : undefined,
      durationMinutes: valid && start !== undefined ? (end - start) / 60 : undefined,
    })
  } else if (included.allowance_usd === undefined && included.balance_usd === undefined) {
    for (const key of ['session', 'weekly']) {
      const period = object(included[key])
      const percent = number(period.remaining_percent)

      if (percent === undefined || percent < 0 || percent > 100) continue

      windows.push({
        id: `ollama-${key}`,
        label: key === 'session' ? 'Session allowance' : 'Weekly allowance',
        kind: 'subscription',
        scope: 'connection',
        unit: '%',
        remaining: percent,
        used: 100 - percent,
        resetsAt: resetSeconds(period.resets_at),
      })
    }
  }

  return connectionQuota(input, windows, balances, 'Ollama Cloud did not report balances or usage limits.')
}
