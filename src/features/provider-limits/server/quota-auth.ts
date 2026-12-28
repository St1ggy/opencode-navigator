import { providerQuotaCapability } from '../model/provider-capabilities'

import { connectionKey } from './native-context'
import { object } from './native-values'

import type { SelectedModel } from '../../../entities/provider-limit'
import type { NativeQuotaRequest } from './native-context'
import type { Context } from '@opencode/plugin/promise/plugin'

function credentialToken(credential: NativeQuotaRequest['credential'] | undefined) {
  if (!credential || credential.type === 'external') return

  return credential.type === 'oauth' ? credential.access : credential.key
}

function billingTarget(...sources: { headers?: Record<string, string>; settings?: Record<string, unknown> }[]) {
  const targets = new Set<string>()

  const entries = sources.flatMap(({ headers, settings }) => [
    ...Object.entries(object(headers)),
    ...Object.entries(object(settings?.headers)),
  ])

  for (const [key, value] of entries) {
    if (key.toLowerCase() === 'authorization') return false

    if (key.toLowerCase() !== 'x-hf-bill-to') continue

    if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(value) || /^[a-f0-9]{24}$/i.test(value))
      return false

    targets.add(value)
  }

  if (targets.size > 1) return false

  return targets.values().next().value ?? ':personal'
}

export async function nativeQuotaContext(
  host: Context,
  model: SelectedModel,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<NativeQuotaRequest | undefined> {
  const [provider, catalog] = await Promise.all([
    host.provider.get({ providerID: model.providerID }),
    host.model.list(),
  ])
  const selected = catalog.data.find(
    (entry) => entry.providerID === model.providerID && entry.id === model.modelID && entry.enabled,
  )

  if (!selected || !provider.data.integrationID || provider.data.activation === 'disabled') return

  const connection = await host.integration.connection.active(provider.data.integrationID)

  if (!connection) return

  const credential = await host.integration.connection.resolve(connection)
  const token = credentialToken(credential)

  if (!credential || !token) return

  signal.throwIfAborted()
  const canonical = providerQuotaCapability(provider.data.id, provider.data.canonical).id

  if (['zai', 'kimi-for-coding', 'venice'].includes(canonical)) {
    for (const source of [provider.data, selected]) {
      const names = [...Object.keys(object(source.headers)), ...Object.keys(object(source.settings?.headers))]

      if (names.some((name) => /^(authorization|x-api-key|bigmodel-organization|bigmodel-project)$/i.test(name))) return
    }

    if (selected.settings?.baseURL !== undefined && selected.settings.baseURL !== provider.data.settings?.baseURL)
      return
  }

  return {
    model,
    ...(provider.data.id === 'huggingface' && { billingTarget: billingTarget(provider.data, selected) }),
    apiModelID: selected.modelID,
    provider: provider.data,
    canonical,
    connection,
    connectionID: connectionKey(connection),
    credential,
    token,
    signal,
    fetcher,
  }
}

export async function sameNativeConnection(host: Context, input: NativeQuotaRequest) {
  if (['huggingface', 'zai', 'kimi-for-coding', 'venice'].includes(input.canonical)) {
    const latest = await nativeQuotaContext(host, input.model, input.signal, input.fetcher)

    return (
      latest?.canonical === input.canonical &&
      latest.apiModelID === input.apiModelID &&
      latest.provider.id === input.provider.id &&
      latest.credential.type === input.credential.type &&
      latest.billingTarget === input.billingTarget &&
      latest?.connectionID === input.connectionID &&
      latest.token === input.token &&
      latest.provider.integrationID === input.provider.integrationID &&
      latest.provider.settings?.baseURL === input.provider.settings?.baseURL
    )
  }

  const current =
    input.provider.integrationID && (await host.integration.connection.active(input.provider.integrationID))

  if (!current || connectionKey(current) !== input.connectionID) return false

  const credential = await host.integration.connection.resolve(current)
  const token = credentialToken(credential)

  return token === input.token
}

export function requestUsesCredential(request: Request, input: NativeQuotaRequest) {
  const url = new URL(request.url)
  const origins: Record<string, string> = {
    openai: 'https://api.openai.com',
    anthropic: 'https://api.anthropic.com',
    groq: 'https://api.groq.com',
    mistral: 'https://api.mistral.ai',
    venice: 'https://api.venice.ai',
    cerebras: 'https://api.cerebras.ai',
    'fireworks-ai': 'https://api.fireworks.ai',
    google: 'https://generativelanguage.googleapis.com',
  }
  const cloudOrigin =
    url.protocol === 'https:' &&
    ((input.canonical === 'azure' && url.hostname.endsWith('.openai.azure.com')) ||
      (input.canonical === 'google-vertex' && url.hostname.endsWith('.aiplatform.googleapis.com')))

  if (!cloudOrigin && url.origin !== origins[input.canonical]) return false

  const authorization = request.headers.get('authorization')

  if (input.canonical === 'mistral' || input.canonical === 'venice')
    return input.credential.type === 'key' && authorization === `Bearer ${input.token}`

  if (authorization === `Bearer ${input.token}` || authorization === `bearer ${input.token}`) return true

  if (['x-api-key', 'api-key', 'x-goog-api-key'].some((header) => request.headers.get(header) === input.token))
    return true

  return url.hostname === 'generativelanguage.googleapis.com' && url.searchParams.get('key') === input.token
}
