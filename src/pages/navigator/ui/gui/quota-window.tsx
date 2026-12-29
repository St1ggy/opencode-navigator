import { createSignal } from 'solid-js'

import {
  GuiQuotaMeter,
  GuiQuotaMetric,
  GuiResetTimeRow,
  quotaColors,
  quotaOpacity,
} from '../../../../features/provider-limits/gui'
import { quotaPresentation } from '../../../../features/provider-limits/model'

import type { QuotaWindow } from '../../../../entities/provider-limit/model'
import type { Ui } from '@opencode/plugin/gui'

export function GuiQuotaWindow(props: { ui: Pick<Ui, 'Icon' | 'Button'>; window: QuotaWindow; now: number }) {
  const [absolute, setAbsolute] = createSignal(false)
  const view = () => quotaPresentation(props.window, props.now)
  const colors = {
    time: `var(--v2-state-fg-info, ${quotaColors.blue})`,
    normal: 'var(--v2-text-text-muted, currentColor)',
    yellow: `var(--v2-state-fg-warning, ${quotaColors.yellow})`,
    orange: `color-mix(in srgb, var(--v2-state-fg-warning, ${quotaColors.yellow}), var(--v2-state-fg-error, ${quotaColors.red}))`,
    red: `var(--v2-state-fg-error, ${quotaColors.red})`,
  }

  return (
    <div
      data-navigator-quota-window={props.window.id}
      data-pace={view().pace}
      aria-label={props.window.label}
      title={view().paceLabel || undefined}
      style={{ display: 'grid', gap: '6px', 'min-width': '0', margin: '12px 0' }}
    >
      <div
        data-navigator-quota-scales
        style={{
          'border-radius': '7px',
          overflow: 'hidden',
          display: 'grid',
          height: '14px',
          isolation: 'isolate',
          background: 'color-mix(in srgb, currentColor 10%, transparent)',
        }}
      >
        <GuiQuotaMeter
          name={props.window.label}
          value={view().compactValue}
          ratio={view().ratio}
          color={colors[view().pace]}
          opacity={quotaOpacity.quota}
          foreground
        />
        <GuiQuotaMeter
          name={`Time remaining · ${props.window.label}`}
          value={view().period.ratio === undefined ? '' : view().period.detail}
          ratio={view().period.ratio}
          color={colors.time}
          opacity={quotaOpacity.time}
        />
      </div>
      <div
        style={{
          display: 'flex',
          'flex-wrap': 'wrap',
          'justify-content': 'space-between',
          gap: '4px 8px',
          'min-width': '0',
        }}
      >
        <GuiQuotaMetric
          kind="quota"
          name={`Quota remaining · ${props.window.label}`}
          value={view().compactValue}
          color={colors[view().pace]}
        />
        <GuiQuotaMetric
          kind="time"
          color={colors.time}
          name={`Time remaining · ${props.window.label}`}
          value={view().period.ratio === undefined ? 'Unknown' : view().period.detail}
        />
      </div>
      <GuiResetTimeRow
        ui={props.ui}
        label={absolute() ? view().absoluteReset : view().relativeReset}
        value=""
        absolute={absolute()}
        disabled={!view().canToggleReset}
        onToggle={() => setAbsolute((value) => !value)}
      />
    </div>
  )
}
