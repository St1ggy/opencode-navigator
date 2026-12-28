import { resetCreditLifetime } from '../../../../entities/provider-limit/quota'
import { resetCreditView } from '../../model/reset-credit-view'

import type { BankedResetCredit } from '../../../../entities/provider-limit/quota'

export function renderResetCards(
  ui: UiLibrary,
  credits: readonly BankedResetCredit[],
  summary: string,
  expanded: Set<string>,
  toggle: (id: string) => void,
  finish: (credit?: BankedResetCredit) => void,
  disabled: boolean,
) {
  const now = Date.now()
  const cards = credits.map((credit, index) => {
    const view = resetCreditView(credit, now)
    const { label, remaining } = resetCreditLifetime(credit, now)
    const open = expanded.has(credit.id)

    return ui.col(
      { key: `credit-${index}`, gap: 6, pad: 10, radius: 10, fill: 'surface-1', w: 'full', shrink: false },
      [
        ui.row({ gap: 6, align: 'center' }, [
          ui.icon('rotate-ccw', { size: 16 }),
          ui.text(view.title, { weight: 'semibold', wrap: true, grow: 1 }),
          ui.text(view.status, { color: 'text-weak' }),
        ]),
        ui.text(label, { color: 'text-weak' }),
        remaining === undefined
          ? null
          : ui.row({ key: `expiry-${index}`, w: 'full', h: 4, radius: 2, clip: true, fill: 'border-weak' }, [
              remaining ? ui.row({ w: `${remaining * 100}%`, h: 'full', fill: 'status-info' }) : null,
            ]),
        open && credit.description ? ui.text(credit.description, { wrap: true }) : null,
        ui.row({ gap: 6, justify: 'end' }, [
          credit.description
            ? ui.button({
                key: `details-${index}`,
                icon: 'info',
                text: open ? 'Hide details' : 'Provider details',
                onPress: () => toggle(credit.id),
              })
            : null,
          ui.button({
            key: `review-${index}`,
            text: 'Review credit',
            label: `Review ${view.title}`,
            disabled: disabled || !view.canReview,
            onPress: () => finish(credit),
          }),
        ]),
      ],
    )
  })

  return ui.col({ h: 'full', w: 'full', gap: 8, pad: 12 }, [
    ui.text('Banked Resets', { weight: 'semibold' }),
    ui.text(summary, { wrap: true }),
    ui.col({ scrollY: true, minH: 0, grow: 1, gap: 8 }, cards),
    ui.button({ text: 'Close', onPress: () => finish() }),
  ])
}
