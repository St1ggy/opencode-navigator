import type { McpItem, readMcpCatalog } from '../../catalog'

export type RuneMcpControls = {
  modes?: ReadonlyMap<string, 'direct' | 'code' | 'unknown'>
  reviewRouting?: (name: string, mode: 'direct' | 'code') => void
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

export function canToggleRuneMcp(panel: Pick<RuneMcpControls, 'writable'>, status: unknown) {
  return panel.writable && (status === 'connected' || status === 'disabled' || status === 'failed')
}

export function renderRuneMcpRow(
  ui: UiLibrary,
  panel: RuneMcpControls,
  { name, status, error }: NonNullable<ReturnType<typeof readMcpCatalog>>[number],
  prefix = '',
  toggle: () => void = () => void panel.setConnected(name, status !== 'connected'),
) {
  const label =
    typeof status === 'string' && Object.hasOwn(statusNames, status)
      ? statusNames[status as McpItem['status']]
      : 'Status unavailable'
  const pending = panel.pending(name) || status === 'pending'
  const checked = status === 'connected'
  const enabled = canToggleRuneMcp(panel, status)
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
        onChange: toggle,
      })

  const mode = panel.modes?.get(name)
  const routing = mode && { code: 'Code Mode', direct: 'Direct', unknown: undefined }[mode]
  const review =
    panel.reviewRouting && mode && mode !== 'unknown'
      ? ui.iconButton({
          key: `${prefix}routing-${name}`,
          icon: 'code-slash',
          label: `Review ${routing} routing for ${name}`,
          help: 'Review manual routing change',
          disabled: pending,
          onPress: () => panel.reviewRouting?.(name, mode),
        })
      : null

  const description = routing ? `${label} · ${routing}` : label
  const controls = ui.row({ align: 'center', gap: 6, shrink: false }, [
    panel.reviewRouting ? ui.row({ w: 30, justify: 'center' }, [review]) : null,
    ui.row({ w: 30, justify: 'center' }, [info]),
    ui.row({ w: 40, h: 24, align: 'center', justify: 'center' }, [connection]),
  ])

  if (prefix) return ui.settingsRow({ id: `${prefix}${name}`, title: name, description }, controls)

  return ui.row({ w: 'full', gap: 6, align: 'center' }, [
    ui.col({ grow: 1, shrink: true, minW: 0, py: 4, gap: 2 }, [
      ui.text(name, { wrap: true }),
      ui.text(description, { wrap: true, color: 'text-weak', size: 12 }),
    ]),
    controls,
  ])
}
