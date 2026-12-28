export const EXECUTE_PAYLOADS = ['input', 'output', 'error'] as const
export type ExecutePayload = (typeof EXECUTE_PAYLOADS)[number]

export function executePayloadLabel(kind: ExecutePayload) {
  if (kind === 'input') return 'Code'

  return kind === 'output' ? 'Response' : 'Error'
}

export function executePayloadAction(kind: ExecutePayload, expanded: boolean) {
  if (kind === 'input') return expanded ? 'Show code' : 'All execute parameters'

  if (kind === 'output') return expanded ? 'Show response' : 'Full response JSON'

  return expanded ? 'Show error' : 'Full error JSON'
}

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function payloadText(payload: unknown) {
  if (payload === undefined) return 'Not exposed by this host.'

  return typeof payload === 'string' ? payload : JSON.stringify(payload, undefined, 2)
}

export function executePayloadContent(kind: ExecutePayload, value: unknown, raw: boolean) {
  if (value === undefined) return { text: '', language: undefined, available: false }

  if (raw) return { text: JSON.stringify(value, undefined, 2), language: 'json', available: true }

  if (kind === 'input' && object(value) && typeof value.code === 'string')
    return { text: value.code, language: 'javascript', available: true }

  if (kind === 'error' && object(value) && typeof value.message === 'string' && value.message.trim())
    return { text: value.message, language: undefined, available: true }

  if (kind === 'output' && Array.isArray(value) && value.length === 1) {
    const part: unknown = value[0]

    if (object(part) && Object.keys(part).length === 2 && part.type === 'text' && typeof part.text === 'string')
      return { text: part.text, language: undefined, available: true }
  }

  return { text: payloadText(value), language: typeof value === 'string' ? undefined : 'json', available: true }
}
