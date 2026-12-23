import { setTimeout } from 'node:timers/promises'
// eslint-disable-next-line import-x-js/no-unresolved -- The fixture is installed beside the packed Navigator.
import { NavigatorQuotaRpc } from 'opencode-navigator/rpc'

export default {
  id: 'navigator-rune-fixture-quota',
  async setup(host) {
    const provider = await host.provider.transform((providers) => {
      providers.update('synthetic', (info) => {
        info.name = 'Synthetic provider'
        info.activation = 'enabled'
        info.package = '@opencode/ai/providers/openai-compatible'
        info.settings = { baseURL: 'http://127.0.0.1:9/v1' }
      })
      providers.models.update('synthetic', 'synthetic', (model) => {
        model.name = 'Synthetic quota model'
        model.limit = { context: 16_384, output: 4096 }
      })
      providers.models.update('synthetic', 'synthetic-other', (model) => {
        model.name = 'Synthetic alternate model'
        model.limit = { context: 16_384, output: 4096 }
      })
    })
    const selection = await host.model.transform((models) => models.default.set('synthetic', 'synthetic'))
    let reads = 0
    const rpc = await host.rpc.register(NavigatorQuotaRpc, {
      capabilities: async () => [],
      async read({ providerID, modelID, sessionID, variant }, { signal }) {
        const session = await host.session.get({ sessionID })

        if (providerID !== 'synthetic' || host.location.directory !== session.location.directory)
          throw new Error('Synthetic quota request used the wrong provider or location')

        const model = { providerID, modelID, sessionID, ...(variant && { variant }) }
        const base = { model, providerId: providerID, providerName: 'Synthetic remote quota', fetchedAt: Date.now() }

        if (modelID === 'synthetic-other')
          return {
            ...base,
            availability: 'rate_limited',
            message: 'Synthetic provider rate limited the read.',
            windows: [],
          }

        const read = ++reads

        await setTimeout(1000, undefined, { signal })

        if (read === 2) throw new Error('Synthetic transient quota RPC failure')

        return {
          ...base,
          availability: 'ready',
          connectionID: 'synthetic-remote-connection',
          windows: [
            {
              id: 'synthetic-period',
              label: 'Synthetic window',
              scope: 'model',
              modelID,
              remaining: 37,
              unit: '%',
              resetsAt: Math.floor(Date.now() / 1000) + 72,
              durationMinutes: 120,
            },
            { id: 'synthetic-no-reset', label: 'Synthetic undated', scope: 'model', modelID, remaining: 20, unit: '%' },
          ],
          balances: [
            { id: 'credits', label: 'Credits', amount: `${12 + read - 1}.345`, unit: 'credits', scope: 'account' },
          ],
        }
      },
    })

    return async () => {
      await rpc.dispose()
      await selection.dispose()
      await provider.dispose()
    }
  },
}
