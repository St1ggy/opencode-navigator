import { version } from '../../../package.json'
import { codexBindingAccount } from '../../entities/preferences/model'
import { createCodexQuotaAdapter, resetAttemptMatches } from '../../features/provider-limits/model'
import { createNodeCodexClient } from '../gui/adapters/node-codex'

import { consumeRuneReset } from './reset'

import type { PreferencesStore } from '../../entities/preferences/model'
import type { SelectedModel } from '../../entities/provider-limit/quota'
import type { RuneCodexRequest } from './contract'

function valid(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 512
}

export async function runeCodexRequest(
  input: RuneCodexRequest,
  store: PreferencesStore,
  client = createNodeCodexClient({ version }),
  verify?: () => Promise<boolean>,
) {
  const { providerID, modelID, sessionID, connectionID, hostAccount } = input.target

  if (
    [providerID, modelID, sessionID, connectionID].some((value) => !valid(value)) ||
    !connectionID.startsWith('credential:') ||
    (hostAccount !== undefined && !valid(hostAccount))
  )
    throw new Error('Invalid Codex target')

  async function binding() {
    const document = await store.load()

    return codexBindingAccount(document.user.codexAccountBindings ?? {}, { providerID, connectionID }, modelID)
  }
  const previous = await binding()
  const accountID = hostAccount ?? previous
  const signal = AbortSignal.timeout(15_000)
  const adapter = createCodexQuotaAdapter(client)

  try {
    if (input.action === 'read' || input.action === 'review' || input.action === 'consume') {
      if (!accountID) return {}

      const model: SelectedModel = {
        providerID,
        modelID,
        sessionID,
        accountID,
        accountSource: hostAccount ? 'host' : 'binding',
        hostConnection: { status: 'ready', id: connectionID, method: 'oauth', providerID: 'openai' },
      }
      const document = await store.load()
      const pending = document.user.pendingResetAttempt
      const matches = !pending || resetAttemptMatches(model, pending)

      if (
        input.action !== 'read' &&
        (!matches ||
          input.accountID !== accountID ||
          pending?.idempotencyKey !== input.pendingKey ||
          (input.creditID !== undefined && !valid(input.creditID)))
      )
        throw new Error('Reset target changed')

      if (input.action === 'consume') {
        if (!verify) throw new Error('Live connection verification required')

        return await consumeRuneReset({
          model: { ...model, accountID },
          signal,
          client,
          pending,
          store,
          creditID: input.creditID,
          verify,
          bindingValid: async () => Boolean(hostAccount) || previous === (await binding()),
        })
      }

      const snapshot =
        input.action === 'review' && !pending
          ? await adapter.prepareResetCreditConsumption!(model, input.creditID, signal)
          : await adapter.read(model, signal)

      if (!hostAccount && previous !== (await binding())) throw new Error('Codex binding changed')

      return { snapshot, pendingKey: matches ? pending?.idempotencyKey : undefined, blocked: !matches }
    }

    if (hostAccount || (input.action !== 'discover' && input.action !== 'link'))
      throw new Error('Invalid binding operation')

    const discovered = await adapter.discoverAccount!(signal)

    if (!valid(discovered)) throw new Error('Missing Codex identity')

    if (input.action === 'discover') return { accountID: discovered, previous }

    if (previous !== input.previous || discovered !== input.accountID) throw new Error('Codex account changed')

    await store.update({
      expectedCodexAccount: previous ?? null,
      user: { codexAccountBinding: { providerID, connectionID, accountID: discovered } },
    })

    return { accountID: discovered }
  } finally {
    client.dispose()
  }
}
