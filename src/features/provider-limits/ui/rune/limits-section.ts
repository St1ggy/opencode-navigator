import { resetCreditLifetime } from '../../../../entities/provider-limit/quota'
import { quotaBalanceValue } from '../../model/balance-value'

import { renderQuotaWindow } from './quota-window'

import type { ProviderQuotaSnapshot } from '../../../../entities/provider-limit/quota'

export type RuneLimitsPanel = {
  status: 'no-model' | 'unavailable' | 'idle' | 'loading' | 'setup' | 'error' | 'ready'
  snapshot?: ProviderQuotaSnapshot
  refresh?: () => Promise<void>
  link?: () => Promise<void>
  showCredits?: (body: string) => void
  pendingReset?: boolean
  absolute?: ReadonlySet<string>
  toggleReset?: (id: string) => void
}

const statusMessage: Partial<Record<RuneLimitsPanel['status'], string>> = {
  'no-model': 'No model selected in the composer.',
  unavailable: 'The selected server is unavailable.',
  idle: 'Refresh to read provider limits.',
  setup: 'Enable the Navigator server plugin on the selected server to read provider limits.',
  error: 'Could not read provider limits. Refresh to retry.',
}

function renderSnapshot(ui: UiLibrary, panel: RuneLimitsPanel, snapshot: ProviderQuotaSnapshot) {
  if (snapshot.availability !== 'ready')
    return ui.text(snapshot.message ?? `Provider limits: ${snapshot.availability.replaceAll('_', ' ')}`, {
      color: 'text-weak',
      w: 'full',
      minW: 0,
      wrap: true,
    })

  const now = Date.now()
  const updated = new Date(snapshot.fetchedAt).toLocaleTimeString()
  const windows = snapshot.windows.map((window) =>
    renderQuotaWindow(ui, window, now, panel.absolute?.has(window.id) ?? false, () => panel.toggleReset?.(window.id)),
  )
  const balances = snapshot.balances?.map((balance) =>
    ui.settingsRow({ id: balance.id, title: balance.label }, ui.text(quotaBalanceValue(balance))),
  )

  return ui.col({ gap: 8, w: 'full' }, [
    ui.text(`${snapshot.providerName} · Updated ${updated}`, { color: 'text-weak' }),
    ...windows,
    ...(balances ?? []),
    windows.length === 0 && !balances?.length
      ? ui.text(snapshot.message ?? 'No quota windows or balances supplied.', { color: 'text-weak' })
      : null,
  ])
}

export function renderRuneLimits(ui: UiLibrary, panel: RuneLimitsPanel) {
  const message = statusMessage[panel.status]
  const resets = panel.snapshot?.bankedResets
  const credits = resets?.credits
  const show = panel.showCredits
  const banked =
    show && (panel.pendingReset || (resets && (resets.availableCount > 0 || credits?.length)))
      ? ui.button({
          key: 'limits-banked-resets',
          text: panel.pendingReset ? 'Banked Resets (pending)' : `Banked Resets (${resets?.availableCount})`,
          onPress: () => {
            const details = credits
              ?.map((credit) =>
                [
                  credit.title || `Credit ${credit.id}`,
                  `${credit.status} · ${resetCreditLifetime(credit, Date.now()).label}`,
                  credit.description,
                ]
                  .filter(Boolean)
                  .join('\n'),
              )
              .join('\n\n')

            const count = resets ? `${resets.availableCount} available` : 'Available count unknown'

            show(`${count}\n\n${details || 'The provider did not supply individual credit details.'}`)
          },
        })
      : null

  return {
    actions: [
      ...(banked ? [banked] : []),
      panel.status === 'loading'
        ? ui.loader({ label: 'Reading provider limits' })
        : ui.iconButton({
            key: 'limits-refresh',
            icon: 'refresh',
            size: 'small',
            label: 'Refresh Limits',
            help: 'Refresh Limits',
            disabled: !panel.refresh,
            onPress: panel.refresh,
          }),
    ],
    body: () => [
      message ? ui.text(message, { color: 'text-weak', w: 'full', minW: 0, wrap: true }) : null,
      panel.snapshot ? renderSnapshot(ui, panel, panel.snapshot) : null,
      panel.link
        ? ui.button({
            key: 'limits-link-codex',
            text: panel.snapshot?.availability === 'ready' ? 'Relink Codex account' : 'Link Codex account',
            onPress: () => void panel.link?.(),
          })
        : null,
    ],
  }
}
