import type { McpItem, readMcpCatalog } from '../../catalog'

export type RuneMcpControls = {
  writable: boolean
  pending: (name: string) => boolean
  details: (name: string, message: string) => Promise<void>
  setConnected: (name: string, connected: boolean) => Promise<void>
}

const statusNames: Record<McpItem['status'], string> = {
  connected: 'Connected',
  disabled: 'Disconnected',
  failed: 'Failed',
  needs_auth: 'Sign-in required',
  needs_client_registration: 'Client registration required',
  pending: 'Connecting',
}

export function renderRuneMcpRow(
  ui: UiLibrary,
  panel: RuneMcpControls,
  { name, status, error }: NonNullable<ReturnType<typeof readMcpCatalog>>[number],
  prefix = '',
) {
  const label =
    typeof status === 'string' && Object.hasOwn(statusNames, status)
      ? statusNames[status as McpItem['status']]
      : 'Status unavailable'
  const pending = panel.pending(name) || status === 'pending'
  const checked = status === 'connected'
  const enabled = panel.writable && (checked || status === 'disabled' || status === 'failed')
  const action = checked ? 'Disconnect' : 'Connect'
  const info = error
    ? ui.iconButton({
        key: `${prefix}error-${name}`,
        icon: 'info',
        label: `MCP error for ${name}`,
        onPress: () => void panel.details(name, error),
      })
    : null
  const connection = pending
    ? ui.loader({ label: `${name}: Changing connection`, size: 16 })
    : ui.switch({
        key: `${prefix}connection-${name}`,
        label: `${action} ${name}`,
        checked,
        disabled: !enabled,
        onChange: () => void panel.setConnected(name, !checked),
      })

  return ui.settingsRow(
    { id: `${prefix}${name}`, title: name, description: label },
    ui.row({ align: 'center', gap: 6 }, [
      ui.row({ w: 30, justify: 'center' }, [info]),
      ui.row({ w: 40, h: 24, align: 'center', justify: 'center' }, [connection]),
    ]),
  )
}
