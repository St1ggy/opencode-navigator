import { windowRows } from './window-rows'

export type RuneArchiveActions = () => {
  busy: boolean
  disabled?: boolean
  automatic?: { enabled: boolean; toggle(value: boolean): void }
  label: string
  description: string
  check(): void
  browse(): void
}

export type SettingsSession = {
  defaults: { busy: boolean; run(action: 'save' | 'reload' | 'layout' | 'behavior' | 'mcp' | 'trust'): Promise<void> }
  guide(): void
  toolbar(): void
  trust(): void
  portable(): void
  groups(kind: 'mcp' | 'skill'): void
  quickActions(): void
  sections(): void
  presets(kind: 'layout' | 'mcp'): void
  codeMode(): void
  hostSettings(): void
  placement: { active: boolean; canFloat: boolean; change(): void; reset(): void }
  behavior: {
    busy: boolean
    minutes: number
    enabled: boolean
    toggle(value: boolean): void
    edit(kind: 'limits' | 'mcp' | 'toolbar'): void
  }
}

export function settingsRows(
  selected: string,
  ui: UiLibrary,
  version: string,
  openProject: () => void,
  changelog: () => Promise<void>,
  report: () => void,
  session?: SettingsSession,
  archive?: RuneArchiveActions,
) {
  function row(
    id: string,
    title: string,
    description: string,
    onPress: () => void,
    text = 'Manage',
    key = `navigator-${id}`,
    disabled = false,
  ) {
    return ui.settingsRow(
      { id, title, description },
      ui.button({ key, label: `${text} ${title}`, text, onPress, disabled }),
    )
  }

  if (selected === 'about') {
    const update = archive?.()

    return [
      ui.settingsRow(
        { id: 'version', title: 'Version', description: 'Experimental Navigator for Rune Desktop' },
        ui.text(version, { color: 'text-weak' }),
      ),
      ...(update
        ? [
            ui.settingsRow(
              { id: 'updates', title: 'Navigator updates', description: update.description },
              ui.row({ gap: 4, wrap: true }, [
                update.busy
                  ? ui.loader({ label: 'Updating Navigator', size: 16 })
                  : ui.button({
                      key: 'navigator-update',
                      text: update.label,
                      disabled: update.disabled,
                      onPress: update.check,
                    }),
                ui.iconButton({
                  key: 'navigator-releases',
                  icon: 'arrow-up-right',
                  label: 'Browse GitHub releases',
                  help: 'Browse GitHub releases',
                  onPress: update.browse,
                }),
              ]),
            ),
            ...(update.automatic
              ? [
                  ui.settingsRow(
                    {
                      id: 'automatic-updates',
                      title: 'Install updates automatically',
                      description: 'Local V2 TUI, server and Rune. Checks on startup and daily.',
                    },
                    ui.switch({
                      key: 'navigator-auto-update',
                      label: 'Install updates automatically',
                      checked: update.automatic.enabled,
                      disabled: update.busy,
                      onChange: ({ checked }) => {
                        if (typeof checked === 'boolean') update.automatic?.toggle(checked)
                      },
                    }),
                  ),
                ]
              : []),
          ]
        : []),
      ...(session
        ? [row('guide', 'Navigator guide', 'Explore Navigator and configure sections.', session.guide, 'Open')]
        : []),
      row('changelog', 'Changelog', 'Browse changes by version.', () => void changelog(), 'Browse'),
      row('report', 'Report a bug', 'Review a public GitHub issue before sending.', report, 'Draft'),
      row('project', 'Project', 'Documentation and issues', openProject, 'Open on GitHub'),
    ]
  }

  if (!session) return [ui.text('Open a session to edit Navigator settings.', { color: 'text-weak' })]

  const { behavior } = session
  const defaults = (
    action: Parameters<SettingsSession['defaults']['run']>[0],
    title: string,
    description: string,
    text = 'Restore',
  ) =>
    row(
      `defaults-${action}`,
      title,
      description,
      () => void session.defaults.run(action),
      text,
      `navigator-defaults-${action}`,
      session.defaults.busy,
    )

  switch (selected) {
    case 'layout': {
      return [
        row('section-settings', 'Sections', 'Choose which sections appear and in what order.', session.sections),
        defaults('save', 'Layout default', 'Use this layout in future sessions.', 'Save default'),
        defaults('layout', 'Configured layout', 'Restore visibility, expansion and order.'),
        defaults('reload', 'Shared settings', 'Read saved changes and discard temporary layout overrides.', 'Reload'),
      ]
    }

    case 'actions': {
      return [
        row(
          'quick-action-settings',
          'Quick Actions',
          'Set sidebar visibility and order by scope.',
          session.quickActions,
        ),
        row('toolbar', 'Pinned toolbar', 'Choose private shortcuts, icons and labels.', session.toolbar),
      ]
    }

    case 'skills': {
      return [
        row('trusted-skills', 'Trusted Skills', 'Manage confirmation for exact local source paths.', session.trust),
        defaults('trust', 'Skill confirmations', 'Ask again for all trusted sources.'),
        row('skill-groups', 'Skill groups', 'Private assignments by exact Skill source.', () =>
          session.groups('skill'),
        ),
      ]
    }

    case 'mcp': {
      return [
        row(
          'remember-mcp',
          'Remember MCP states',
          'For remote servers, enable this in Worktree. Unverified addresses stay temporary.',
          () => behavior.edit('mcp'),
          'Configure',
          'navigator-remember-mcp',
          behavior.busy,
        ),
        row('mcp-groups', 'MCP groups', 'Private assignments by exact server name.', () => session.groups('mcp')),
        defaults('mcp', 'Remembered MCP states', 'Clear saved connections for one scope.', 'Clear'),
      ]
    }

    case 'presets': {
      return [
        row(
          'layout-presets',
          'Layout presets',
          'Review saved layouts and linked workspace profiles.',
          () => session.presets('layout'),
          'Manage',
          'settings-layout-presets',
        ),
        row(
          'mcp-presets',
          'MCP presets',
          'Review connection changes before applying a preset.',
          () => session.presets('mcp'),
          'Manage',
          'settings-mcp-presets',
        ),
        row(
          'portable-open',
          'Portable settings',
          'Import or copy layout, MCP settings, and placement',
          session.portable,
          'Open',
        ),
      ]
    }

    case 'behavior': {
      const { placement } = session

      return [
        row(
          'overflow',
          'Toolbar overflow',
          'Keep one row with More or wrap shortcuts.',
          () => behavior.edit('toolbar'),
          'Configure',
          'navigator-overflow',
          behavior.busy,
        ),
        ui.settingsRow(
          {
            id: 'limits-refresh',
            title: 'Refresh Limits in this session',
            description: `Every ${behavior.minutes} min while Navigator is visible. Stops on session change.`,
          },
          ui.row({ align: 'center', gap: 6 }, [
            ui.button({
              key: 'navigator-limits-interval',
              text: 'Interval',
              disabled: behavior.busy,
              onPress: () => behavior.edit('limits'),
            }),
            ui.switch({
              key: 'navigator-limits-auto',
              label: 'Refresh Limits periodically',
              checked: behavior.enabled,
              onChange: ({ checked }) => {
                if (typeof checked === 'boolean') behavior.toggle(checked)
              },
            }),
          ]),
        ),
        row(
          'code-mode-placement',
          'Code Mode',
          'Choose where Execute activity appears in the sidebar.',
          session.codeMode,
          'Placement',
        ),
        row(
          'host-settings',
          'OpenCode settings',
          'Manage session permissions, appearance and shortcuts.',
          session.hostSettings,
          'Open',
        ),
        ...windowRows(ui, placement),
        defaults('behavior', 'Shared behavior', 'Restore defaults including terminal settings.'),
      ]
    }

    default: {
      return []
    }
  }
}
