import { quotaBalanceValue } from '../../model/balance-value'

import { renderQuotaWindow } from './quota-window'

import type { ProviderQuotaSnapshot } from '../../../../entities/provider-limit/quota'

export type RuneLimitsPanel = {
  status: 'no-model' | 'unavailable' | 'idle' | 'loading' | 'setup' | 'error' | 'ready'
  snapshot?: ProviderQuotaSnapshot
  refresh?: () => Promise<void>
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

  return ui.col({ gap: 8, w: 'full' }, [
    ui.row({ gap: 8, align: 'center' }, [
      ui.text('Limits', { weight: 'semibold', color: 'text-strong' }),
      ui.spacer(),
      panel.status === 'loading'
        ? ui.loader({ label: 'Reading provider limits' })
        : ui.iconButton({
            key: 'limits-refresh',
            icon: 'refresh',
            label: 'Refresh Limits',
            disabled: !panel.refresh,
            onPress: panel.refresh,
          }),
    ]),
    message ? ui.text(message, { color: 'text-weak' }) : null,
    panel.snapshot ? renderSnapshot(ui, panel, panel.snapshot) : null,
  ])
}
