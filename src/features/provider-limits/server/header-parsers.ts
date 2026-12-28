import { number } from './native-values'

import type { QuotaWindow } from '../../../entities/provider-limit'

function reset(value: string | null, now: number): number | undefined {
  if (!value || value.length > 128) return

  if (value.includes('T')) {
    const time = Date.parse(value)

    return Number.isFinite(time) ? time / 1000 : undefined
  }

  // oxlint-disable-next-line sonarjs/super-linear-regex -- Reset headers are bounded to 128 characters above.
  const parts = [...value.matchAll(/(\d+(?:\.\d+)?)(ms|[dhms])/g)]

  if (parts.length === 0 || parts.map((part) => part[0]).join('') !== value) return

  const units: Record<string, number> = { d: 86_400, h: 3600, m: 60, s: 1, ms: 0.001 }

  return now / 1000 + parts.reduce((seconds, part) => seconds + Number(part[1]) * units[part[2]], 0)
}

function counterWindow(
  modelID: string,
  headers: Headers,
  now: number,
  prefix: string,
  suffix: string,
  label: string,
  unit: string,
  durationMinutes?: number,
  parseReset = reset,
): QuotaWindow[] {
  const total = number(headers.get(`${prefix}limit-${suffix}`))
  const remaining = number(headers.get(`${prefix}remaining-${suffix}`))

  if (
    (total === undefined && remaining === undefined) ||
    (total !== undefined && total < 0) ||
    (remaining !== undefined && remaining < 0)
  )
    return []

  const resetsAt = parseReset(headers.get(`${prefix}reset-${suffix}`), now)

  return [
    {
      id: `${prefix}${suffix}`,
      label,
      modelID,
      unit,
      kind: 'rate_limit',
      ...(total !== undefined && { total }),
      ...(remaining !== undefined && { remaining }),
      ...(total !== undefined && remaining !== undefined && { used: total - remaining }),
      ...(durationMinutes !== undefined && { durationMinutes }),
      ...(resetsAt !== undefined && { resetsAt }),
    },
  ]
}

function milliseconds(value: string | null) {
  return value && /^\d{13}$/.test(value) ? Number(value) / 1000 : undefined
}

function veniceHeaders(modelID: string, headers: Headers, now: number) {
  return ['requests', 'tokens'].flatMap((field) => {
    const minutes = field === 'tokens' ? 1 : undefined
    const rows = counterWindow(modelID, headers, now, 'x-ratelimit-', field, field, field, minutes, milliseconds)

    return rows.filter((row) => row.used === undefined || row.used >= 0)
  })
}

export function nativeHeaderWindows(
  providerID: string,
  modelID: string,
  headers: Headers,
  now = Date.now(),
): QuotaWindow[] {
  if (providerID === 'venice') return veniceHeaders(modelID, headers, now)

  const windows: QuotaWindow[] = []
  const add = (prefix: string, suffix: string, label: string, unit: string, durationMinutes?: number) => {
    windows.push(...counterWindow(modelID, headers, now, prefix, suffix, label, unit, durationMinutes))
  }

  const genericFields = ['openai', 'groq', 'azure'].includes(providerID) ? ['requests', 'tokens', 'project-tokens'] : []
  const periodsByField: Record<string, number> =
    providerID === 'groq' ? { requests: 1440, tokens: 1, 'project-tokens': 1 } : {}

  for (const field of genericFields) {
    add(
      'x-ratelimit-',
      field,
      field.replaceAll('-', ' '),
      field === 'requests' ? 'requests' : 'tokens',
      periodsByField[field],
    )
  }

  if (providerID === 'mistral') {
    // Calendar months vary in length. A 429 alone can also mean temporary model capacity loss.
    add('x-ratelimit-', 'req-second', 'Requests / second', 'requests', 1 / 60)
    add('x-ratelimit-', 'req-minute', 'Requests / minute', 'requests', 1)
    add('x-ratelimit-', 'tokens-minute', 'Tokens / minute', 'tokens', 1)
    add('x-ratelimit-', 'tokens-month', 'Tokens / month', 'tokens')
  }

  const periodDurations: Record<string, number> = { minute: 1, hour: 60, day: 1440 }
  const periods = providerID === 'cerebras' ? ['minute', 'hour', 'day'] : []

  for (const period of periods) {
    for (const field of ['requests', 'req', 'tokens'])
      add(
        'x-ratelimit-',
        `${field}-${period}`,
        `${field === 'req' ? 'requests' : field} / ${period}`,
        field === 'tokens' ? 'tokens' : 'requests',
        periodDurations[period],
      )
  }
  const anthropicFields = providerID === 'anthropic' ? ['requests', 'tokens', 'input-tokens', 'output-tokens'] : []
  const priorityFields = providerID === 'anthropic' ? ['input-tokens', 'output-tokens'] : []

  for (const field of anthropicFields)
    add('anthropic-ratelimit-', field, field.replaceAll('-', ' '), field === 'requests' ? 'requests' : 'tokens', 1)
  for (const field of priorityFields)
    add('anthropic-priority-', field, `Priority ${field.replaceAll('-', ' ')}`, 'tokens', 1)

  if (['fireworks-ai', 'fireworks'].includes(providerID)) {
    for (const [field, label] of [
      ['prompt', 'Total prompt throughput'],
      ['uncached-prompt', 'Uncached prompt throughput'],
      ['cache-adjusted-prompt', 'Cache-adjusted prompt throughput'],
      ['generated', 'Output throughput'],
    ]) {
      const total = number(headers.get(`x-ratelimit-limit-tokens-${field}`))

      if (total !== undefined && total >= 0)
        windows.push({ id: `fireworks-${field}`, label, modelID, total, unit: 'tokens/min', kind: 'configured_limit' })
    }
  }

  return windows
}
