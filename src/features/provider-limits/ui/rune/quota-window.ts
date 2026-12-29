import { quotaPresentation } from '../../model/quota-presentation'
import { quotaOpacity } from '../quota-colors'

import type { QuotaWindow } from '../../../../entities/provider-limit/quota'

const paceColors = {
  normal: 'text-weak',
  yellow: 'status-warning',
  orange: 'avatar-orange',
  red: 'status-danger',
} as const

function layer(ui: UiLibrary, ratio: number | undefined, fill: Color, opacity: number, key: string) {
  return ratio ? ui.row({ key, pin: { left: 0, top: 0 }, w: `${ratio * 100}%`, h: 'full', fill, opacity }) : null
}

export function renderQuotaWindow(
  ui: UiLibrary,
  window: QuotaWindow,
  now: number,
  absolute: boolean,
  toggle: (() => void) | undefined,
) {
  const view = quotaPresentation(window, now)
  const label = `${window.label}: ${view.value}`
  const reset = absolute ? view.absoluteReset : view.relativeReset
  const resetControl = view.canToggleReset
    ? ui.button({
        key: `reset-${window.id}`,
        icon: 'arrow-left-right',
        text: reset,
        label: `${window.label}: ${reset}`,
        help: absolute ? 'Show remaining time' : 'Show reset date and time',
        onPress: toggle,
      })
    : ui.text(reset, { color: 'text-weak' })

  const legend = ui.row({ gap: 8, w: 'full', wrap: true, justify: 'between', align: 'center' }, [
    ui.row({ key: `quota-label-${window.id}`, gap: 4, align: 'center', label, help: label, minW: 0 }, [
      ui.icon('gauge', { size: 14, color: paceColors[view.pace] }),
      ui.text('Quota', { color: 'text-weak' }),
      ui.text(view.compactValue, { wrap: true, minW: 0 }),
    ]),
    ui.row(
      { key: `period-label-${window.id}`, gap: 4, align: 'center', help: `${window.label}: ${view.period.detail}` },
      [
        ui.icon('clock', { size: 14, color: 'status-info' }),
        ui.text('Time', { color: 'text-weak' }),
        ui.text(view.period.ratio === undefined ? 'Unknown' : view.period.detail),
      ],
    ),
  ])

  return ui.col({ key: window.id, gap: 4, w: 'full' }, [
    ui.box(
      {
        key: `quota-track-${window.id}`,
        fill: 'border-weak',
        h: 14,
        radius: 7,
        clip: true,
        w: 'full',
        help: view.paceLabel || label,
      },
      [
        layer(ui, view.period.ratio, 'status-info', quotaOpacity.time, `period-fill-${window.id}`),
        layer(ui, view.ratio, paceColors[view.pace], quotaOpacity.quota, `quota-fill-${window.id}`),
      ],
    ),
    legend,
    resetControl,
  ])
}
