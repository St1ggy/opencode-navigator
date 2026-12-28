import { toolbarPinKey } from '../../../../entities/preferences/toolbar'
import { isIconChoiceId } from '../../../../shared/lib/icon-choices'
import { native } from '../../../../shared/lib/icon-choices/desktop'
import { fitToolbarButtons } from '../../model/layout'

import type { IconChoiceId } from '../../../../shared/lib/icon-choices'
import type { PinnedToolbarModel } from '../../model/controller'

const icons: Partial<Record<IconChoiceId, BuiltinIconName>> = native

export function iconName(id: string) {
  const choice = isIconChoiceId(id) ? id : 'bolt'

  return icons[choice] ?? `navigator-${choice}`
}

export function renderRuneToolbar(
  ui: UiLibrary,
  model: PinnedToolbarModel,
  panelWidth: number,
  wrap: boolean,
  more: (items: { key: string; label: string }[]) => Promise<void>,
) {
  const pins = model.pins()

  if (pins.length === 0) return null

  const width = Math.max(0, panelWidth - 24)
  const items = pins.map((pin) => {
    const key = toolbarPinKey(pin)
    const view = model.view(pin)
    const label = [view.text, view.label, view.reason].filter(Boolean).join(' · ')
    const size = Math.min(
      width,
      12 + view.icons.length * 20 + (view.text ? Math.min(140, 12 + view.text.length * 9) : 0),
    )

    return { key, label, view, size }
  })

  function button({ key, label, view, size }: (typeof items)[number]) {
    const props = {
      key: `pin-${key}`,
      label,
      help: label,
      w: size,
      h: 28,
      shrink: false,
      onPress: () => model.run(key),
    }

    if (view.icons.length <= 1)
      return ui.button({
        ...props,
        variant: 'ghost-muted',
        size: 'small',
        text: view.text,
        icon: view.icons.length > 0 ? iconName(view.icons[0]) : undefined,
      })

    // A native button has one icon slot. Keep multi-icon pins a single focus target.
    return ui.row(
      {
        ...props,
        role: 'button',
        focusable: true,
        hover: 'surface-hover',
        press: 'surface-press',
        radius: 4,
        align: 'center',
        justify: 'center',
        gap: 4,
        px: 6,
      },
      [
        ...view.icons.map((icon) => ui.icon(iconName(icon), { size: 16, role: 'none', shrink: false })),
        view.text ? ui.text(view.text, { minW: 0, shrink: true, noWrap: true, truncate: true }) : null,
      ],
    )
  }

  const rows: UiNode[] = []
  let rest = items

  while (rest.length > 0) {
    const count = fitToolbarButtons(
      width,
      rest.map((item) => item.size),
      wrap ? 0 : 56,
      4,
    )
    const visible = wrap ? Math.max(count, 1) : count
    const buttons = rest.slice(0, visible).map((item) => button(item))

    rest = rest.slice(visible)

    if (!wrap && rest.length > 0) {
      const hidden = rest

      buttons.push(
        ui.button({
          key: 'pins-more',
          text: 'More',
          label: 'More pinned items',
          size: 'small',
          w: Math.min(56, width),
          onPress: () => void more(hidden),
        }),
      )
      rest = []
    }

    rows.push(ui.row({ w: 'full', gap: 4, justify: 'center' }, buttons))
  }

  return ui.frame(
    {
      key: 'navigator-pins',
      label: 'Pinned shortcuts',
      focusGroup: true,
      w: 'full',
      px: 12,
      pb: 4,
      gap: 4,
      ...(rows.length > 3 && { maxH: 96, scrollY: true }),
    },
    rows,
  )
}
