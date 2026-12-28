import { connectionQuota, resetSeconds } from './connection-quotas'
import { matchingOrigin } from './native-context'
import { QuotaReadError, readProviderJson } from './native-http'
import { number, object } from './native-values'

import type { QuotaWindow } from '../../../entities/provider-limit'
import type { NativeQuotaRequest } from './native-context'

function glmWindows(body: Record<string, unknown>) {
  const { limits } = object(body.data)

  if (body.success !== true || body.code !== 200 || !Array.isArray(limits))
    throw new QuotaReadError(body.code === 401 || body.code === 403 ? body.code : 502, 'GLM quota unavailable')

  const windows: QuotaWindow[] = []

  for (const row of limits) {
    const { type, percentage, unit, number: count, nextResetTime } = object(row)
    const used = number(percentage)

    if (type !== 'TOKENS_LIMIT' || used === undefined || used < 0 || used > 100) continue

    const multiplier = new Map([
      [3, 60],
      [6, 10_080],
      [1, 1440],
    ]).get(typeof unit === 'number' ? unit : -1)
    const duration =
      multiplier && typeof count === 'number' && count > 0 && Number.isSafeInteger(count * multiplier)
        ? multiplier * count
        : undefined

    windows.push({
      id: `glm-${windows.length}`,
      label: duration ? `GLM Coding Plan · ${duration} min` : 'GLM Coding Plan',
      kind: 'subscription',
      scope: 'connection',
      unit: '%',
      used,
      remaining: 100 - used,
      durationMinutes: duration,
      resetsAt:
        typeof nextResetTime === 'number' && Number.isSafeInteger(nextResetTime) && nextResetTime >= 1e12
          ? nextResetTime / 1000
          : undefined,
    })
  }

  return windows
}

function kimiWindows(body: Record<string, unknown>) {
  const windows: QuotaWindow[] = []
  const rows = [body.usage, ...(Array.isArray(body.limits) ? body.limits : [])]

  for (const [index, row] of rows.entries()) {
    const entry = object(row)
    const detail = object(entry.detail ?? entry)
    const total = number(detail.limit)
    const used = number(detail.used)
    const left = number(detail.remaining)

    if (total === undefined || total <= 0 || (used === undefined && left === undefined)) continue

    if (used !== undefined && left !== undefined && used + left !== total) continue

    const remaining = used === undefined ? left : Math.max(0, total - used)

    if (remaining === undefined || remaining < 0 || remaining > total) continue

    const window = object(entry.window)
    const duration = number(window.duration ?? entry.duration ?? detail.duration)
    const unit = window.timeUnit ?? entry.timeUnit ?? detail.timeUnit
    const multiplier =
      typeof unit === 'string'
        ? new Map([
            ['MINUTE', 1],
            ['HOUR', 60],
            ['DAY', 1440],
          ]).get(unit.replace(/^TIME_UNIT_/, ''))
        : undefined
    const minutes = duration && multiplier ? duration * multiplier : undefined
    const percent = (remaining / total) * 100

    windows.push({
      id: `kimi-${index}`,
      label: index === 0 ? 'Kimi Code plan' : `Kimi Code limit ${index}`,
      kind: 'subscription',
      scope: 'connection',
      unit: '%',
      remaining: percent,
      used: 100 - percent,
      durationMinutes: minutes && minutes > 0 && Number.isSafeInteger(minutes) ? minutes : undefined,
      resetsAt: resetSeconds(detail.resetTime ?? detail.resetAt ?? detail.reset_time ?? detail.reset_at),
    })
  }

  return windows
}

export async function readCodingPlan(input: NativeQuotaRequest) {
  const { provider, model, credential, canonical, fetcher, token, signal } = input
  const id = provider.id

  if (credential.type === 'external' || id !== model.providerID || provider.integrationID !== id) return

  const configured = provider.settings?.baseURL

  if (configured !== undefined && (typeof configured !== 'string' || !configured.startsWith('https://'))) return

  if (canonical === 'kimi-for-coding') {
    const base = new Map([
      ['kimi-for-coding', 'https://api.kimi.com'],
      ['kimi-code-plan-cn', 'https://api.kimi.com'],
      ['kimi-code-plan-global', 'https://api.kimi.ai'],
    ]).get(id)

    if (!base || !matchingOrigin(provider, [base])) return

    const body = await readProviderJson(fetcher, `${base}/coding/v1/usages`, token, signal)

    return connectionQuota(input, kimiWindows(body), [], 'No Kimi Code allowance was reported.')
  }

  const origin = new Map([
    ['zai-coding-plan', 'https://api.z.ai'],
    ['zhipuai-coding-plan', 'https://open.bigmodel.cn'],
  ]).get(id)

  if (canonical !== 'zai' || credential.type !== 'key' || !origin || !matchingOrigin(provider, [origin])) return

  const body = await readProviderJson(fetcher, `${origin}/api/monitor/usage/quota/limit`, token, signal, {
    apiKeyHeader: 'Authorization',
  })

  return connectionQuota(input, glmWindows(body), [], 'No GLM Coding Plan token allowance was reported.')
}
