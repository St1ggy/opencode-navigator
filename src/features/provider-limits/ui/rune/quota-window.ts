import { quotaPresentation } from '../../model/quota-presentation'

import type { QuotaWindow } from '../../../../entities/provider-limit/quota'

const paceColors = {
  normal: 'text-weak',
  yellow: 'status-warning',
  orange: 'avatar-orange',
  red: 'status-danger',
} as const

function scale(ui: UiLibrary, ratio: number | undefined, color: Color) {
  const fill = ratio ? ui.row({ w: `${ratio * 100}%`, h: 'full', fill: color }) : null

  return ui.row({ fill: 'border-weak', h: 3, w: 'full' }, [fill])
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

  return ui.col({ key: window.id, gap: 4, w: 'full' }, [
    ui.row({ gap: 4, align: 'center', label, help: label }, [
      ui.icon('gauge', { size: 14, color: 'text-weak' }),
      ui.text(view.compactValue),
    ]),
    ui.col({ gap: 1, radius: 4, clip: true, w: 'full', help: view.paceLabel || label }, [
      scale(ui, view.ratio, paceColors[view.pace]),
      scale(ui, view.period.ratio, 'status-info'),
    ]),
    ui.row({ gap: 4, align: 'center' }, [
      ui.icon('clock', { size: 14, color: 'text-weak' }),
      ui.text(view.period.ratio === undefined ? 'Unknown' : view.period.detail, { color: 'text-weak' }),
    ]),
    resetControl,
  ])
}
