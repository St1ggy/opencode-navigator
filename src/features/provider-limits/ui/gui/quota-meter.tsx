export function GuiQuotaMeter(props: {
  value: string
  ratio?: number
  color: string
  name: string
  opacity: number
  foreground?: boolean
}) {
  return (
    <div
      role="meter"
      aria-label={props.name}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={props.ratio === undefined ? undefined : Math.round(props.ratio * 100)}
      aria-valuetext={props.value}
      style={{ 'grid-area': '1 / 1', opacity: props.opacity, 'z-index': props.foreground ? 1 : 0 }}
    >
      <div style={{ height: '100%', width: `${(props.ratio ?? 0) * 100}%`, background: props.color }} />
    </div>
  )
}
