import type { McpItem } from '../catalog'

export type { McpItem } from '../catalog'

export type McpSource = {
  list(target: { routing: { directory?: string; workspace?: string } }): readonly McpItem[]
  refresh(
    target: { routing: { directory?: string; workspace?: string } },
    force: boolean,
    signal: AbortSignal,
  ): Promise<readonly McpItem[]>
}

export type McpTarget = {
  key: string
  scope: string
  routing: { directory: string; workspace?: string }
}

export type McpMutation = (
  target: McpTarget,
  name: string,
  action: 'connect' | 'disconnect',
  signal: AbortSignal,
) => Promise<void>
