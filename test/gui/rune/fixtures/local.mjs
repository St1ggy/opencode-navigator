export default {
  id: 'navigator-rune-local-quota',
  async setup(host) {
    if (!host.options?.endpoint) return

    await host.session.hook('http.request', () => {
      throw new Error('Inference is forbidden in the local Rune fixture')
    })
    await host.provider.transform((providers) => {
      providers.update('synthetic-codex', (info) => {
        info.name = 'Synthetic Codex'
        info.activation = 'enabled'
        info.canonical = 'openai'
        info.integrationID = 'openai'
        info.package = '@opencode/ai/providers/openai-compatible'
        info.settings = { baseURL: 'http://127.0.0.1:9/no-inference' }
      })
      providers.models.update('synthetic-codex', 'synthetic-model', (model) => {
        model.name = 'Synthetic Codex model'
        model.limit = { context: 16_384, output: 4096 }
      })
    })
  },
}
