import { existsSync, readFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'
// eslint-disable-next-line import-x-js/no-unresolved -- The fixture is installed beside the packed Navigator.
import { NavigatorQuotaRpc } from 'opencode-navigator/rpc'

const payload = readFileSync(new URL('provider-snapshots.json', import.meta.url), 'utf8')
const samples = new Map(Object.entries(JSON.parse(payload)))

export default {
  id: 'navigator-rune-fixture-quota',
  async setup(host) {
    const provider = await host.provider.transform((providers) => {
      for (const id of ['synthetic-console', 'opencode-go']) {
        providers.update(id, (info) => {
          info.name = id === 'opencode-go' ? 'Synthetic Go' : 'Synthetic Console'
          info.integrationID = 'opencode'
          info.activation = 'enabled'
          info.package = '@opencode/ai/providers/openai-compatible'
          info.settings = { baseURL: 'http://127.0.0.1:9/no-inference' }
        })
        providers.models.update(id, 'workspace', (model) => {
          model.name = 'Synthetic workspace model'
          model.cost = [{ input: 1, output: 1, cache: { read: 0, write: 0 } }]
          model.limit = { context: 16_384, output: 4096 }
        })
      }
      providers.update('synthetic', (info) => {
        info.name = 'Synthetic provider'
        info.activation = 'enabled'
        info.package = '@opencode/ai/providers/openai-compatible'
        info.settings = {
          baseURL: process.env.NAVIGATOR_TEST_MODEL_URL ?? 'http://127.0.0.1:9/v1',
          apiKey: 'synthetic-fixture-key',
        }
      })
      providers.models.update('synthetic', 'synthetic', (model) => {
        model.name = 'Synthetic quota model'
        model.limit = { context: 16_384, output: 4096 }
      })
      providers.models.update('synthetic', 'synthetic-other', (model) => {
        model.name = 'Synthetic alternate model'
        model.limit = { context: 16_384, output: 4096 }
      })
      for (const id of samples.keys())
        providers.models.update('synthetic', id, (model) => {
          model.name = id
          model.limit = { context: 16_384, output: 4096 }
        })
    })
    const selection = await host.model.transform((models) => models.default.set('synthetic', 'synthetic'))
    const forcedFailures = new Set()
    const rpc = await host.rpc.register(NavigatorQuotaRpc, {
      capabilities: async () => [],
      async read({ providerID, modelID, sessionID, variant, force }, { signal }) {
        const session = await host.session.get({ sessionID })

        if (
          providerID !== 'synthetic' ||
          (!samples.has(modelID) && !['synthetic', 'synthetic-other'].includes(modelID)) ||
          host.location.directory !== session.location.directory
        )
          throw new Error('Synthetic quota request used the wrong provider, model or location')

        const model = { providerID, modelID, sessionID, ...(variant && { variant }) }
        const base = { model, providerId: providerID, providerName: 'Synthetic remote quota', fetchedAt: Date.now() }
        const sample = samples.get(modelID)

        if (sample) return { ...sample, ...base, providerName: sample.providerName }

        if (modelID === 'synthetic-other')
          return {
            ...base,
            availability: 'rate_limited',
            message: 'Synthetic provider rate limited the read.',
            windows: [],
          }

        while (existsSync(`${host.location.directory}/hold-mcp`)) await setTimeout(50, undefined, { signal })
        await setTimeout(1000, undefined, { signal })

        if (existsSync(`${host.location.directory}/empty-limits`))
          return { ...base, availability: 'ready', windows: [] }

        if (existsSync(`${host.location.directory}/fail-limits`)) throw new Error('Synthetic quota fixture offline')

        if (force && !forcedFailures.has(sessionID)) {
          forcedFailures.add(sessionID)

          throw new Error('Synthetic transient quota RPC failure')
        }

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
            { id: 'credits', label: 'Credits', amount: force ? '14.345' : '12.345', unit: 'credits', scope: 'account' },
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
