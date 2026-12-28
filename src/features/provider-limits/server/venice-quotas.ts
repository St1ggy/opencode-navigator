import { connectionQuota } from './connection-quotas'
import { balance, number, object } from './native-values'

import type { QuotaWindow } from '../../../entities/provider-limit'
import type { NativeQuotaRequest } from './native-context'

const units = new Map([
  ['RPM', 'requests/min'],
  ['TPM', 'tokens/min'],
  ['RPD', 'requests/day'],
])

export function veniceQuota(input: NativeQuotaRequest, body: Record<string, unknown>) {
  const data = object(body.data)
  const funds = object(data.balances)
  const balances = ['USD', 'DIEM', 'BUNDLED_CREDITS'].flatMap((unit) =>
    balance(`venice-${unit}`, 'Key balance', funds[unit], unit, 'key'),
  )
  const models = Array.isArray(data.rateLimits) ? data.rateLimits.map((entry) => object(entry)) : []
  const matches = models.filter((entry) => input.apiModelID && entry.apiModelId === input.apiModelID)
  const limits = matches.length === 1 ? matches[0].rateLimits : undefined
  const rows = Array.isArray(limits) ? limits.map((entry) => object(entry)) : []
  const windows: QuotaWindow[] = []

  for (const [type, unit] of units) {
    const entries = rows.filter((entry) => entry.type === type)
    const total = entries.length === 1 ? number(entries[0].amount) : undefined

    if (total === undefined || total < 0 || !Number.isSafeInteger(total)) continue

    windows.push({
      id: `venice-${type}`,
      label: `Configured ${type}`,
      modelID: input.model.modelID,
      kind: 'configured_limit',
      unit,
      total,
    })
  }

  return connectionQuota(input, windows, balances, 'Venice reported no key balances or matching model limits.')
}
