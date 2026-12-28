import type { McpPresets } from '../../../shared/config'

export function matchingMcpPreset(items: readonly { name: string; status: unknown }[], presets: McpPresets) {
  if (items.length === 0) return

  return Object.keys(presets)
    .sort((left, right) => left.localeCompare(right))
    .find((name) => {
      const states = presets[name]

      return (
        Object.keys(states).length === items.length &&
        items.every(
          (item) =>
            (item.status === 'connected' && states[item.name] === 'enabled') ||
            (item.status === 'disabled' && states[item.name] === 'disabled'),
        )
      )
    })
}
