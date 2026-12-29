import { type BoxRenderable, type ColorInput, RGBA, parseColor } from '@opentui/core'
import { createMemo, createSignal } from 'solid-js'

import { subtleLineColor, useIcons } from '../../../shared/ui'

import { quotaColors, quotaOpacity } from './quota-colors'

import type { TuiPluginApi } from '@opencode-ai/plugin/tui'

function blend(base: ColorInput, layer: ColorInput, alpha: number) {
  const a = parseColor(base)
  const b = parseColor(layer)

  return RGBA.fromValues(a.r + (b.r - a.r) * alpha, a.g + (b.g - a.g) * alpha, a.b + (b.b - a.b) * alpha)
}

export function QuotaMeter(props: {
  api: TuiPluginApi
  ratio?: number
  period?: number
  value: string
  timeValue: string
  pace: 'normal' | 'yellow' | 'orange' | 'red'
}) {
  const icons = useIcons()
  const [columns, setColumns] = createSignal(0)
  const scale = createMemo(() => {
    const theme = props.api.theme.current
    const track = subtleLineColor(theme.backgroundPanel, theme.borderSubtle)
    const colors = {
      normal: theme.textMuted,
      yellow: theme.warning ?? quotaColors.yellow,
      orange: theme.warning && theme.error ? blend(theme.warning, theme.error, 0.5) : quotaColors.orange,
      red: theme.error ?? quotaColors.red,
    }
    const quota = colors[props.pace]
    const clock = theme.info ?? quotaColors.blue
    const time = blend(track, clock, quotaOpacity.time)
    const q = Math.round((props.ratio ?? 0) * columns())
    const t = Math.round((props.period ?? 0) * columns())
    const both = Math.min(q, t)
    const end = Math.max(q, t)
    const text = icons.style() === 'text'
    let line = text ? '#'.repeat(end) + '-'.repeat(columns() - end) : '█'.repeat(columns())

    if (!text && columns() >= 2) line = icons.icon('selectionLeft') + line.slice(1, -1) + icons.icon('selectionRight')

    if (props.ratio === undefined && props.period === undefined) line = 'Scale unknown'

    return {
      quota,
      clock,
      overlap: line.slice(0, both),
      single: line.slice(both, end),
      rest: line.slice(end),
      mixed: blend(time, quota, quotaOpacity.quota),
      outer: q > t ? blend(track, quota, quotaOpacity.quota) : time,
      track,
    }
  })
  const narrow = () => columns() < 16 + Bun.stringWidth(props.value) + Bun.stringWidth(props.timeValue)
  const metric = (kind: 'quota' | 'clock', label: string, value: () => string) => (
    <text height={1} maxWidth="100%" wrapMode="none" fg={props.api.theme.current.text}>
      <span style={{ fg: scale()[kind] }}>{icons.icon(kind)}</span>
      <span style={{ fg: props.api.theme.current.textMuted }}>
        {columns() >= label.length + 3 + Bun.stringWidth(value()) ? ` ${label} ` : ' '}
      </span>
      {value()}
    </text>
  )

  return (
    <box
      width="100%"
      height={narrow() ? 3 : 2}
      minWidth={0}
      overflow="hidden"
      onSizeChange={function (this: BoxRenderable) {
        setColumns(this.width)
      }}
    >
      <text width="100%" height={1} wrapMode="none" truncate fg={scale().mixed}>
        {scale().overlap}
        <span style={{ fg: scale().outer }}>{scale().single}</span>
        <span style={{ fg: scale().track }}>{scale().rest}</span>
      </text>
      <box
        width="100%"
        height={narrow() ? 2 : 1}
        flexDirection={narrow() ? 'column' : 'row'}
        justifyContent="space-between"
        overflow="hidden"
      >
        {metric('quota', 'Quota', () => props.value)}
        {metric('clock', 'Time', () => props.timeValue)}
      </box>
    </box>
  )
}
