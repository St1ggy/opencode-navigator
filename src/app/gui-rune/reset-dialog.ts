import { resetCreditOutcomeMessage } from '../../features/provider-limits/rune'

import type { ProviderQuotaSnapshot } from '../../entities/provider-limit/quota'
import type { RuneCodexTarget } from '../rune-preferences-helper/contract'
import type { createRunePreferences } from './preferences'
import type { createResetPicker } from './reset-picker'

type ResetOptions = {
  target: RuneCodexTarget
  snapshot: ProviderQuotaSnapshot
  pendingKey?: string
  blocked?: boolean
  live(): boolean
  verify(): Promise<boolean>
  refresh(): Promise<void>
}

export function createRuneResetDialog(
  { Dialog, Toast }: WindowContext['services'],
  helper: Pick<ReturnType<typeof createRunePreferences>, 'codex'>,
  picker: ReturnType<typeof createResetPicker>,
) {
  let busy = false

  async function select(body: string, options: ResetOptions) {
    const { snapshot, pendingKey } = options
    const credits = snapshot.bankedResets?.credits ?? []
    const blocked = Boolean(options.blocked || (!pendingKey && snapshot.ordinaryUsageAllowed !== false))
    const reason = options.blocked
      ? 'Resolve the pending reset on its original account and model.'
      : 'No eligible exhausted window was reported.'
    let creditID: string | undefined
    let label = 'Provider selects the credit'

    if (!pendingKey && credits.length > 0) {
      const summary = `${snapshot.bankedResets?.availableCount} available`
      const credit = await picker(credits, blocked ? `${summary} · ${reason}` : summary, blocked)

      if (
        blocked ||
        !credit ||
        !credits.includes(credit) ||
        credit.type !== 'codexRateLimits' ||
        credit.status !== 'available' ||
        (credit.expiresAt !== undefined &&
          (!Number.isFinite(credit.expiresAt) || credit.expiresAt <= Date.now() / 1000))
      )
        return

      creditID = credit.id
      label = credit.title || `Credit ${credit.id}`
    } else {
      if (blocked || (!pendingKey && !snapshot.bankedResets?.availableCount)) {
        await Dialog.AlertAsync({ title: 'Banked Resets', body: blocked ? `${body}\n\n${reason}` : body })

        return
      }

      const option = pendingKey
        ? { label: 'Review pending reset', value: 'retry' }
        : { label: 'Review one credit', description: label, value: 'any' }
      const selected = await Dialog.SelectAsync({ title: 'Banked Resets', body, options: [option] })

      if (selected !== option.value) return
    }

    return { label, creditID }
  }

  return async function show(body: string, options: ResetOptions) {
    const { target, snapshot, pendingKey, live, verify, refresh } = options
    const accountID = snapshot.accountId

    if (busy || !accountID || !live() || Dialog.AnyOpen()) return

    busy = true
    let submitted = false

    try {
      const choice = await select(body, options)

      if (!choice || !(await verify())) return

      const { label, creditID } = choice
      const request = { operation: 'codex' as const, target, accountID, creditID, pendingKey }
      const review = await helper.codex({ ...request, action: 'review' })

      if (
        review.snapshot?.accountId !== accountID ||
        review.pendingKey !== pendingKey ||
        review.blocked ||
        !(await verify()) ||
        Dialog.AnyOpen()
      )
        throw new Error('Review changed')

      const detail = pendingKey
        ? 'Reuse the original attempt. No new credit will be selected.'
        : `${label}. This may reset other eligible Codex windows.`
      const confirmed = await Dialog.ConfirmAsync({
        title: pendingKey ? 'Reconcile the pending reset?' : 'Use one banked reset?',
        body: `Account ${accountID} · model ${target.modelID}\n${detail}`,
        confirmLabel: pendingKey ? 'Reconcile attempt' : 'Use one credit',
        destructive: true,
      })

      if (!confirmed || !(await verify())) return

      submitted = true
      const { outcome } = await helper.codex({ ...request, action: 'consume' }, verify)

      if (!outcome || !resetCreditOutcomeMessage[outcome]) throw new Error('Unknown outcome')

      if (live()) Toast.Show({ title: resetCreditOutcomeMessage[outcome] })
    } catch {
      if (live())
        Toast.Show({
          title: submitted
            ? 'Reset not confirmed. Reopen Banked Resets to check the pending attempt.'
            : 'Could not verify this credit and account. Refresh Limits and retry.',
          variant: 'error',
        })
    } finally {
      busy = false

      if (submitted && live()) await refresh()
    }
  }
}
