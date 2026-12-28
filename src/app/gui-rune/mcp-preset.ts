import { canToggleRuneMcp } from '../../entities/mcp/rune'
import { mcpPresetPreview } from '../../shared/lib/preset-preview'

import type { McpItem } from '../../entities/mcp/catalog'
import type { RuneMcpControls } from '../../entities/mcp/rune'
import type { DesiredMcpStates } from '../../shared/config'

export type RuneMcpChange = { name: string; action: 'connect' | 'disconnect' }

export function runeMcpPreview(
  panel: Pick<RuneMcpControls, 'pending'>,
  rows: readonly { name: string; status: unknown }[],
  states: DesiredMcpStates,
) {
  const ready = rows.map((row) => ({
    ...row,
    status:
      !panel.pending(row.name) && canToggleRuneMcp({ writable: true }, row.status)
        ? (row.status as McpItem['status'])
        : 'pending',
  }))

  return mcpPresetPreview(ready, states)
}

export async function runRuneMcpPreset(input: {
  states: DesiredMcpStates
  reviewed: readonly RuneMcpChange[]
  current: () => boolean
  read: () => Promise<{ name: string; status: unknown }[]>
  persist?: () => Promise<void>
  mutate: (change: RuneMcpChange) => Promise<void>
  wait: (seconds: number) => Promise<unknown>
}) {
  const rows = await input.read()

  if (!input.current()) throw new Error('Session or server changed. Reopen the preview.')

  const { changes } = runeMcpPreview({ pending: () => false }, rows, input.states)

  if (JSON.stringify(changes) !== JSON.stringify(input.reviewed))
    throw new Error('MCP connections changed. Review the refreshed preview and apply again.')

  await input.persist?.()
  for (const change of changes) {
    if (!input.current()) throw new Error('Session or server changed during preset application.')

    await input.mutate(change)
  }

  let remaining = changes

  // The host can acknowledge a connection request before the live catalog settles.
  for (const delay of [0, 0.1, 0.25, 0.5, 1]) {
    if (remaining.length === 0) break

    if (delay > 0) await input.wait(delay)

    if (!input.current()) throw new Error('Session or server changed during preset application.')

    const settled = await input.read()

    if (!input.current()) throw new Error('Session or server changed during preset application.')

    const statuses = new Map(settled.map(({ name, status }) => [name, status]))

    remaining = changes.filter(
      ({ name, action }) => statuses.get(name) !== (action === 'connect' ? 'connected' : 'disabled'),
    )
  }

  return remaining.map(({ name }) => name)
}
