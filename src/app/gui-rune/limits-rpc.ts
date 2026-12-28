import { PROVIDER_QUOTA_RPC_ID, normalizeProviderQuota } from '../../entities/provider-limit/quota'
import { desktopUsage, desktopUsageFailure } from '../desktop-usage'

import type { ProviderQuotaSnapshot } from '../../entities/provider-limit/quota'
import type { DesktopUsageResponse } from '../desktop-usage'
import type { RuneLimitsTarget } from './limits-target'

export type RuneLimitsResult =
  | { status: 'setup' | 'error' }
  | {
      status: 'ready'
      snapshot: ProviderQuotaSnapshot
      link?: () => Promise<void>
      reset?: (body: string) => Promise<void>
      pendingReset?: boolean
    }

export async function readRuneLimits(
  server: ServerService,
  { session, model }: RuneLimitsTarget,
  force: boolean,
  models?: ModelsService,
): Promise<RuneLimitsResult> {
  const { providerID, modelID, sessionID, variant } = model

  try {
    const selected = () =>
      models?.List?.().find((entry) => entry.providerId === providerID && entry.modelId === modelID)
    const entry = selected()

    if (entry?.integration === 'opencode') {
      const { free, paid } = entry
      const path = `/api/experimental/usage/limits?location%5Bdirectory%5D=${server.EncodeUri(session.directory)}`
      const response = await server.RequestAsync<DesktopUsageResponse>('GET', path, undefined, {
        server: session.serverId,
      })
      const latest = selected()

      if (latest?.integration !== 'opencode' || latest.free !== free || latest.paid !== paid) return { status: 'error' }

      const name = entry.providerName || providerID
      const snapshot =
        response.ok && response.json
          ? desktopUsage(model, name, session.directory, response.json, free || !paid)
          : desktopUsageFailure(model, name, response.status)

      return { status: 'ready', snapshot }
    }

    const response = await server.RpcAsync(
      PROVIDER_QUOTA_RPC_ID,
      'read',
      { providerID, modelID, sessionID, ...(variant && { variant }), force },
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
