import {
  createCodexQuotaAdapter,
  resetAttemptMatches,
  resetCreditOutcomeMessage,
} from '../../features/provider-limits/model'

import type { PendingResetAttempt, PreferencesStore } from '../../entities/preferences/model'
import type { SelectedModel } from '../../entities/provider-limit/quota'
import type { CodexRpcClient } from '../../features/provider-limits/model'

export async function consumeRuneReset(input: {
  model: SelectedModel & { accountID: string }
  client: CodexRpcClient
  store: PreferencesStore
  signal: AbortSignal
  pending?: PendingResetAttempt
  creditID?: string
  verify(): Promise<boolean>
  bindingValid(): Promise<boolean>
}) {
  const { model, client, store, signal, pending } = input
  const attempt = pending ?? {
    providerID: model.providerID,
    modelID: model.modelID,
    connectionID: model.hostConnection?.id,
    accountID: model.accountID,
    creditID: input.creditID,
    createdAt: Date.now(),
    idempotencyKey: crypto.randomUUID(),
  }
  // The adapter also checks the account during read-only eligibility checks.
  // Persist and ask the live Rune window only at the actual submission boundary.
  const guarded = createCodexQuotaAdapter({
    dispose: client.dispose,
    async request<Result>(method: string, params?: unknown, requestSignal?: AbortSignal) {
      if (method === 'account/rateLimitResetCredit/consume') {
        if (!(await input.verify()) || !(await input.bindingValid())) throw new Error('Connection changed')

        signal.throwIfAborted()

        if (!pending) await store.update({ user: { pendingResetAttempt: attempt } })

        const document = await store.load()
        const current = document.user.pendingResetAttempt

        if (
          !current ||
          current.idempotencyKey !== attempt.idempotencyKey ||
          !resetAttemptMatches(model, current) ||
          current.creditID !== attempt.creditID ||
          !(await input.bindingValid())
        )
          throw new Error('Reset attempt changed')

        signal.throwIfAborted()
      }

      return client.request<Result>(method, params, requestSignal)
    },
  })
  const outcome = await guarded.consumeResetCredit!(model, { ...attempt, uncertain: Boolean(pending) }, signal)

  if (!Object.hasOwn(resetCreditOutcomeMessage, outcome)) throw new Error('Unknown reset outcome')

  await store.update({ user: { clearPendingResetAttempt: attempt.idempotencyKey } })

  return { outcome }
}
