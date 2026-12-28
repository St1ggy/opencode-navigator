import type { SidebarSection } from '../../../../shared/config'

export type RuneSidebarSection = Exclude<SidebarSection, 'lsp'>

export type RuneSectionLayout = {
  sections: Readonly<Record<RuneSidebarSection, boolean>>
  expanded: Readonly<Record<RuneSidebarSection, boolean>>
  order: readonly SidebarSection[]
  setExpanded(id: RuneSidebarSection, open: boolean): void
}

export type RuneSectionContent = {
  body: () => (UiNode | null)[]
  nested?: () => UiNode
  actions?: UiNode[]
  count?: number
}

const icons = {
  limits: 'monitor',
  todo: 'checklist',
  subagents: 'branch-out',
  skills: 'graduation-cap',
  quick_actions: 'console',
  mcp: 'mcp',
  code_mode: 'code-slash',
} as const satisfies Record<RuneSidebarSection, BuiltinIconName>

export function renderRuneSection(
  ui: UiLibrary,
  id: RuneSidebarSection,
  title: string,
  layout: RuneSectionLayout,
  content: RuneSectionContent,
) {
  const open = layout.expanded[id]
  const key = `navigator-section-${id}`
  const count = content.count?.toString()
  const body = open
    ? ui.col({ key: `${key}-body`, gap: 6, w: 'full', pt: 4 }, [...content.body(), content.nested?.() ?? null])
    : null
  // The native Collapsible's trigger covers only its contents. A pressable row
  // covers the heading up to the separate section actions.
  const heading = ui.row(
    {
      key: `${key}-toggle`,
      role: 'button',
      label: `${open ? 'Collapse' : 'Expand'} ${title}`,
      focusable: true,
      onPress: () => layout.setExpanded(id, !open),
      hover: 'surface-hover',
      press: 'surface-press',
      radius: 4,
      grow: 1,
      shrink: true,
      minW: 0,
      minH: 24,
      gap: 6,
      px: 4,
      align: 'center',
    },
    [
      ui.icon(open ? 'chevron-down' : 'chevron-right', { role: 'none', size: 16, shrink: false, color: 'icon-weak' }),
      ui.icon(icons[id], { role: 'none', size: 16, shrink: false, color: 'icon-base' }),
      ui.text(title, { weight: 'semibold', color: 'text-strong', shrink: true, minW: 0, noWrap: true, truncate: true }),
      count ? ui.text(count, { color: 'text-weak', size: 12, shrink: false }) : null,
    ],
  )

  return ui.col({ key, w: 'full' }, [ui.row({ gap: 4, align: 'center' }, [heading, ...(content.actions ?? [])]), body])
}
