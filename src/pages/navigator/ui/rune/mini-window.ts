import type { MiniWindowRect } from '../../geometry'

export type RuneFloatHandle = 'move' | 'resize'

export type RuneMiniWindow = {
  rect: MiniWindowRect
  drag(handle: RuneFloatHandle, event: UiEvent): void
  nudge(handle: RuneFloatHandle, x: number, y: number): void
  reset(): void
  dock(): void
}

const arrows: Record<string, readonly [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
}
const keys = Object.keys(arrows).flatMap((key) => [key, `shift+${key}`])

function handle(ui: UiLibrary, panel: RuneMiniWindow, mode: RuneFloatHandle) {
  const label = mode === 'move' ? 'Move' : 'Resize'

  return ui.frame(
    {
      keys,
      onKey: ({ keyName }) => {
        const [key, shiftedKey] = (keyName ?? '').split('+', 2)
        const direction = arrows[shiftedKey ?? key]

        if (direction) {
          const step = shiftedKey ? 10 : 1

          panel.nudge(mode, direction[0] * step, direction[1] * step)
        }
      },
    },
    [
      ui.row(
        {
          key: `navigator-float-${mode}`,
          label: `${label} Navigator mini-window`,
          help: 'Drag or use arrow keys. Hold Shift for ten-point steps.',
          focusable: true,
          cursor: mode === 'move' ? 'grab' : 'nwse-resize',
          radius: 5,
          px: 6,
          py: 4,
          onDrag: (event) => panel.drag(mode, event),
        },
        [ui.text(label)],
      ),
    ],
  )
}

export function renderRuneMiniWindow(ui: UiLibrary, panel: RuneMiniWindow, contents: UiNode) {
  const { x, y, width, height } = panel.rect

  return ui.col(
    {
      role: 'region',
      label: 'Navigator mini-window',
      pin: { left: x, top: y },
      w: width,
      h: height,
      fill: 'surface-1',
      shadow: 'floating',
      radius: 12,
      clip: true,
    },
    [
      ui.row({ gap: 4, align: 'center', px: 8, py: 5 }, [
        handle(ui, panel, 'move'),
        handle(ui, panel, 'resize'),
        ui.spacer(),
        ui.button({ key: 'navigator-float-reset', text: 'Reset', label: 'Reset position', onPress: panel.reset }),
        ui.button({ key: 'navigator-float-dock', text: 'Dock', label: 'Dock Navigator', onPress: panel.dock }),
      ]),
      ui.divider(),
      ui.col({ grow: 1, minH: 0 }, [contents]),
    ],
  )
}
