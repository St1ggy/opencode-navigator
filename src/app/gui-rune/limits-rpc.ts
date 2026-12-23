import { PROVIDER_QUOTA_RPC_ID, normalizeProviderQuota } from '../../entities/provider-limit/quota'

import type { ProviderQuotaSnapshot } from '../../entities/provider-limit/quota'
import type { RuneLimitsTarget } from './limits-target'

export type RuneLimitsResult = { status: 'setup' | 'error' } | { status: 'ready'; snapshot: ProviderQuotaSnapshot }

export async function readRuneLimits(
  server: ServerService,
  { session, model }: RuneLimitsTarget,
): Promise<RuneLimitsResult> {
  const { providerID, modelID, sessionID, variant } = model

  try {
    const response = await server.RpcAsync(
      PROVIDER_QUOTA_RPC_ID,
      'read',
      { providerID, modelID, sessionID, ...(variant && { variant }), force: true },
      { server: session.serverId, directory: session.directory },
    )

    if (!response.ok) return { status: response.json?.type === 'rpc.unavailable' ? 'setup' : 'error' }

    const value = response.json?.output as ProviderQuotaSnapshot | undefined

    if (
      value?.providerId !== model.providerID ||
      typeof value.providerName !== 'string' ||
      typeof value.availability !== 'string' ||
      (value.message !== undefined && typeof value.message !== 'string') ||
      value.model?.providerID !== model.providerID ||
      value.model.modelID !== model.modelID ||
      value.model.sessionID !== model.sessionID ||
      (value.model.variant || undefined) !== model.variant
    )
      return { status: 'error' }

    return { status: 'ready', snapshot: normalizeProviderQuota(value) }
  } catch {
    return { status: 'error' }
  }
}
