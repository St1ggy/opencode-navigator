import { normalizeProviderQuota } from '../../../entities/provider-limit/model'
import { NavigatorQuotaRpc } from '../../../entities/provider-limit/server'
import { desktopUsage, desktopUsageFailure } from '../../desktop-usage'

import type { ProviderQuotaAdapter, ProviderQuotaSnapshot } from '../../../entities/provider-limit/model'
import type { GuiSessionScope, createSelectedSessionAccess } from './selected-session'

export function createGuiNativeQuotaAdapter(
  access: ReturnType<typeof createSelectedSessionAccess>,
  scope: GuiSessionScope,
): ProviderQuotaAdapter {
  return {
    id: 'provider-api',
    name: 'Provider-native quotas',
    supports: (model) => model.hostConnection?.status !== 'loading',
    async read(model, signal, force) {
      const request = access.read(scope)
      const catalog = request.data.location
      const provider = () => catalog?.provider?.list(request.location)?.find((item) => item.id === model.providerID)
      const selected = provider()

      if (selected?.integrationID === 'opencode') {
        const usage = request.client.experimental?.usage

        if (typeof usage?.limits !== 'function') return desktopUsageFailure(model, selected.name, 404)

        try {
          const response = await usage.limits({ location: request.location }, { signal })
          const costs = catalog.model
            ?.list(request.location)
            ?.find((item) => item.providerID === model.providerID && item.id === model.modelID)?.cost

          signal.throwIfAborted()

          if (!request.current() || provider()?.integrationID !== 'opencode')
            throw new DOMException('Workspace changed', 'AbortError')

          return desktopUsage(
            model,
            selected.name,
            request.location.directory,
            response,
            Boolean(costs?.length && costs.every((cost) => cost.input === 0)),
          )
        } catch (error) {
          signal.throwIfAborted()

          if (!request.current() || (error instanceof DOMException && error.name === 'AbortError')) throw error

          const failure = error as { status?: number; response?: { status?: number }; _tag?: string }
          let status = failure?.status ?? failure?.response?.status

          if (failure?._tag === 'UnauthorizedError') status = 401
          else if (failure?._tag === 'ForbiddenError') status = 403

          return desktopUsageFailure(model, selected.name, status)
        }
      }

      const base = {
        model,
        providerId: model.providerID,
        providerName: model.providerID,
        fetchedAt: Date.now(),
        windows: [],
      }

      try {
        const value = (await request.client.rpc(NavigatorQuotaRpc).read(
          {
            providerID: model.providerID,
            modelID: model.modelID,
            sessionID: model.sessionID,
            ...(model.variant && { variant: model.variant }),
            ...(model.hostConnection?.id && { connectionID: model.hostConnection.id }),
            force,
          },
          { location: request.location, signal },
        )) as ProviderQuotaSnapshot

        signal.throwIfAborted()

        if (!request.current()) throw new DOMException('Provider quota connection changed', 'AbortError')

        if (model.hostConnection?.id && value.connectionID && value.connectionID !== model.hostConnection.id)
          return {
            ...base,
            availability: 'unauthenticated',
            message: 'The provider connection changed during this read.',
          }

        return normalizeProviderQuota({ ...value, model })
      } catch (error) {
        signal.throwIfAborted()

        if (!request.current()) throw new DOMException('Provider quota connection changed', 'AbortError')

        if (!error || typeof error !== 'object' || !('type' in error) || error.type !== 'rpc.unavailable') throw error

        return {
          ...base,
          availability: 'setup_required',
          message: 'Enable the Navigator server plugin on the selected server to read provider quotas.',
        }
      }
    },
  }
}
