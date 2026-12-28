export function renderRuneSkillRow(
  ui: UiLibrary,
  name: string,
  action: { key: string; label: string; writable: boolean; ambiguous: boolean; recent?: boolean; review: () => void },
) {
  const disabled = !action.writable || action.ambiguous
  const description = action.recent ? `${name} · Recently used` : name

  return ui.row(
    {
      key: action.key,
      role: 'button',
      label: action.label,
      help: action.ambiguous ? 'Ambiguous Skill identity' : description,
      focusable: !disabled,
      disabled,
      onPress: action.review,
      hover: 'surface-hover',
      press: 'surface-press',
      radius: 4,
      minH: 24,
      w: 'full',
      px: 6,
      gap: 6,
      align: 'center',
    },
    [
      ui.text(name, {
        grow: 1,
        shrink: true,
        minW: 0,
        noWrap: true,
        truncate: true,
        color: disabled ? 'text-weak' : 'text-base',
      }),
      action.recent ? ui.icon('clock', { label: 'Recently used', size: 12, shrink: false, color: 'icon-weak' }) : null,
      ui.icon(action.ambiguous ? 'info' : 'chevron-right', {
        role: 'none',
        size: 14,
        shrink: false,
        color: 'icon-weak',
      }),
    ],
  )
}
