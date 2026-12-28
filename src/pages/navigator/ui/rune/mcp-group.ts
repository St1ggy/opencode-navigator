type CatalogRow = { name: string; status: unknown }

export type RuneMcpGroups = (
  group: string,
  members: readonly CatalogRow[],
) => {
  busy: boolean
  checked: boolean
  connect: boolean
  disabled: boolean
  toggle: () => Promise<void>
  failure?: { message: string; disabled: boolean; retry: () => Promise<void> }
}

export function renderRuneMcpGroup(
  ui: UiLibrary,
  group: string,
  count: number,
  controls: ReturnType<RuneMcpGroups>,
  rows: UiNode[],
) {
  const label = `${controls.connect ? 'Connect' : 'Disconnect'} MCP group ${group}`
  const id = `mcp-group-${group}`
  const connection = controls.busy
    ? ui.loader({ label: `${group}: Changing MCP connections`, size: 16 })
    : ui.switch({
        key: `${id}-connection`,
        label,
        checked: controls.checked,
        disabled: controls.disabled,
        onChange: () => void controls.toggle(),
      })

  const heading = ui.row(
    {
      key: `${id}-heading`,
      grow: 1,
      minW: 0,
      minH: 24,
      gap: 6,
      align: 'center',
      focusable: false,
      onPress: controls.disabled ? undefined : () => void controls.toggle(),
    },
    [
      ui.text(group, { weight: 'semibold', grow: 1, shrink: true, minW: 0, noWrap: true, truncate: true }),
      ui.text(String(count), { color: 'text-weak', shrink: false }),
    ],
  )

  return ui.col({ key: id, w: 'full', gap: 2 }, [
    ui.row({ w: 'full', align: 'center', gap: 6 }, [
      heading,
      ui.row({ w: 40, h: 24, align: 'center', justify: 'center', shrink: false }, [connection]),
    ]),
    ui.col({ w: 'full', pl: 8, gap: 2 }, rows),
    controls.failure
      ? ui.col({ w: 'full', gap: 4 }, [
          ui.text(controls.failure.message, { wrap: true, color: 'text-weak' }),
          ui.button({
            key: `${id}-retry`,
            text: 'Retry failed servers',
            label: `Retry failed servers in ${group}`,
            size: 'small',
            disabled: controls.failure.disabled,
            onPress: () => void controls.failure?.retry(),
          }),
        ])
      : null,
  ])
}
