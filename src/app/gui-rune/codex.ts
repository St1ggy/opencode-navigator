import { normalizeProviderQuota } from '../../entities/provider-limit/quota'

import { readRuneLimits } from './limits-rpc'
import { createRuneResetDialog } from './reset-dialog'

import type { RuneCodexTarget } from '../rune-preferences-helper/contract'
import type { RuneLimitsResult } from './limits-rpc'
import type { RuneLimitsTarget } from './limits-target'
import type { createRunePreferences } from './preferences'

function identity(result: RuneLimitsResult): RuneCodexTarget | undefined {
  if (result.status !== 'ready' || result.snapshot.availability !== 'unsupported') return

  const { model, connectionID } = result.snapshot
  const connection = model.hostConnection

  if (
    connection?.status !== 'ready' ||
    connection.providerID !== 'openai' ||
    connection.method !== 'oauth' ||
    typeof connectionID !== 'string' ||
    !connectionID.startsWith('credential:') ||
    connection.id !== connectionID
  )
    return

  return {
    providerID: model.providerID,
    modelID: model.modelID,
    sessionID: model.sessionID,
    connectionID,
    hostAccount: connection.accountID,
  }
}

export function createRuneCodex(
  context: WindowContext,
  helper: Pick<ReturnType<typeof createRunePreferences>, 'codex'>,
  picker: Parameters<typeof createRuneResetDialog>[2],
) {
  const { Server, Servers, Dialog, Toast } = context.services
  const showReset = createRuneResetDialog(context.services, helper, picker)
  let linking = false

  return async function localRead(
    target: RuneLimitsTarget,
    result: RuneLimitsResult,
    current: () => boolean,
    refresh: () => Promise<void>,
  ): Promise<RuneLimitsResult> {
    if (target.session.serverId !== 'local' || !current() || result.status !== 'ready') return result

    const account = identity(result)

    if (!account || typeof Servers.Endpoint !== 'function') return result

    const endpoint = Servers.Endpoint('local')

    if (!endpoint?.sameMachine || !endpoint.url) return result

    function live() {
      const next = Servers.Endpoint('local')

      return current() && next?.sameMachine === true && next.url === endpoint?.url
    }

    async function verify() {
      if (!live()) return false

      const next = identity(await readRuneLimits(Server, target, false))

      return live() && next?.connectionID === account?.connectionID && next?.hostAccount === account?.hostAccount
    }

    const link =
      account.hostAccount === undefined
        ? async () => {
            if (linking || !live() || Dialog.AnyOpen()) return

            linking = true
            try {
              if (!(await verify())) throw new Error('Connection changed')

              const { accountID, previous } = await helper.codex({
                operation: 'codex',
                action: 'discover',
                target: account,
              })

              if (!accountID || !(await verify()) || Dialog.AnyOpen()) throw new Error('Account changed')

              const prior = previous ? `\nCurrent account: ${previous}` : ''
              const confirmed = await Dialog.ConfirmAsync({
                title: 'Link Codex account?',
                body: `Use Codex CLI account ${accountID} for ${account.providerID} (${account.connectionID}) across models and worktrees?${prior}`,
                confirmLabel: 'Link account',
              })

              if (!confirmed) return

              if (!(await verify())) throw new Error('Connection changed')

              await helper.codex({ operation: 'codex', action: 'link', target: account, accountID, previous })

              if (live()) await refresh()
            } catch {
              if (current())
                Toast.Show({
                  title: 'Could not link Codex. Check the selected connection and Codex CLI sign-in.',
                  variant: 'error',
                })
            } finally {
              linking = false
            }
          }
        : undefined

    const notice = (message: string): RuneLimitsResult => ({
      status: 'ready',
      link,
      snapshot: { ...result.snapshot, availability: 'setup_required', message },
    })

    try {
      const { snapshot, pendingKey, blocked } = await helper.codex({
        operation: 'codex',
        action: 'read',
        target: account,
      })

      if (!(await verify())) return { status: 'error' }

      if (!snapshot) return notice('Confirm the Codex CLI account for this ChatGPT connection.')

      if (snapshot.availability === 'unauthenticated')
        return notice('Check the Codex CLI sign-in and the selected ChatGPT account.')

      if (
        snapshot.providerId !== 'codex' ||
        snapshot.model.hostConnection?.id !== account.connectionID ||
        snapshot.model.providerID !== account.providerID ||
        snapshot.model.modelID !== account.modelID ||
        snapshot.model.sessionID !== account.sessionID ||
        !snapshot.accountId ||
        snapshot.accountId !== (account.hostAccount ?? snapshot.model.accountID)
      )
        return { status: 'error' }

      return {
        status: 'ready',
        snapshot: normalizeProviderQuota(snapshot),
        link,
        pendingReset: Boolean(pendingKey || blocked),
        reset: (body) => showReset(body, { target: account, snapshot, pendingKey, blocked, live, verify, refresh }),
      }
    } catch {
      return notice('Could not read Codex limits. Check Codex CLI installation and sign-in, then refresh.')
    }
  }
}
