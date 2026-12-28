import { normalizeProviderQuota, projectWorkspaceUsage } from '../entities/provider-limit/quota'

import type { ProviderQuotaSnapshot, SelectedModel, WorkspaceUsage } from '../entities/provider-limit/quota'

export type DesktopUsageResponse = { location: { directory: string }; data: WorkspaceUsage | null }

export function desktopUsageFailure(
  model: SelectedModel,
  providerName: string,
  status?: number,
): ProviderQuotaSnapshot {
  const states = {
    401: ['unauthenticated', 'Sign in to OpenCode Console to view workspace limits.'],
    403: ['permission_required', 'This connection cannot read OpenCode workspace limits.'],
    429: ['rate_limited', 'OpenCode workspace limits are rate limited. Refresh later.'],
    404: ['unsupported', 'This server does not expose OpenCode workspace limits.'],
  } as const
  const [availability, message] = states[status as keyof typeof states] ?? [
    'unavailable',
    'OpenCode workspace limits are unavailable. Refresh to retry.',
  ]

  return {
    model,
    providerId: model.providerID,
    providerName,
    availability,
    message,
    fetchedAt: Date.now(),
    windows: [],
  }
}

export function desktopUsage(
  model: SelectedModel,
  name: string,
  directory: string,
  response: DesktopUsageResponse,
  free: boolean,
) {
  if (response.location?.directory !== directory) throw new Error('Workspace location changed')

  if (response.data === null) return desktopUsageFailure(model, name, 401)

  const { workspace, budgets, go } = response.data

  if (typeof workspace?.id !== 'string' || !workspace.id.trim() || !Array.isArray(budgets))
    throw new Error('Invalid workspace limits')

  if (go && [go.rolling, go.weekly, go.monthly].some((meter) => typeof meter?.limited !== 'boolean'))
    throw new Error('Incomplete Go allowance')

  return normalizeProviderQuota(
    projectWorkspaceUsage(
      response.data,
      model,
      { id: model.providerID, integrationID: 'opencode', name },
      free ? 'free' : [],
    ),
  )
}
