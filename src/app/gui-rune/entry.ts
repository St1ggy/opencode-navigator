/* eslint-disable typescript/no-require-imports, unicorn/prefer-module -- Rune loads CommonJS in its sandbox. */
import { version } from '../../../package.json'
import { matchingMcpPreset } from '../../entities/mcp/rune'
import { createRuneSettingsPage } from '../../features/sidebar-settings/rune'
import {
  createRuneCatalogLists,
  createRuneStartupSections,
  renderRuneMiniWindow,
  renderSessionPanel,
} from '../../pages/navigator/rune'

import { createRuneBehaviorSettings } from './behavior-settings'
import { createRuneBugReport } from './bug-report'
import { createRuneCatalogGroups } from './catalog-groups'
import { createRuneCatalogPreferences } from './catalog-preferences'
import { createRuneChangelog } from './changelog'
import { createRuneCodeMode } from './code-mode'
import { createRuneCodeModePlacement } from './code-mode-placement'
import { createRuneCodex } from './codex'
import { createRuneConfigReview } from './config-review'
import { createRuneLimits } from './limits'
import { actionListSettings, sectionListSettings } from './list-settings'
import { createManagedUpdate } from './managed-update'
import { createRuneMcp } from './mcp'
import { createRuneMcpGroups } from './mcp-groups'
import { createRuneMcpPreferenceWriter, createRuneMcpRestore } from './mcp-preferences'
import { createRuneMessageSource } from './message-source'
import { createRuneMiniWindow } from './mini-window'
import { createRuneOrderedListSettings } from './ordered-list-settings'
import { createRunePortableSettings } from './portable-settings'
import { createRunePreferences } from './preferences'
import { runeCodeModePlacement } from './preset-defaults'
import { createRunePresetDialogs } from './preset-dialogs'
import { createRunePresetLayout } from './preset-layout'
import { createRuneQuickActions } from './quick-actions'
import { createResetPicker } from './reset-picker'
import { sameRuneSession } from './route'
import { createRuneSearch } from './search'
import { createRuneConfiguration } from './server-config'
import { createSettingsDefaults } from './settings-defaults'
import { createSidebarScroll } from './sidebar-scroll'
import { createRuneSkillTrust } from './skill-trust'
import { createRuneSkills } from './skills'
import { createRuneStartup } from './startup'
import { createRuneSubagents } from './subagents'
import { createRuneTodo } from './todo'
import { runeToolbar } from './toolbar'
import { createRuneToolbarManager } from './toolbar-manager'
import { createRuneTranscript } from './transcript'

const plugin = require('@opencode/plugin')
const ui = require('@opencode/ui')

module.exports = plugin.defineWindow((context) => {
  const { Dialog, Layout, Servers, Sessions, System } = context.services

  function routed() {
    const session = Sessions.Routed()

    return session?.directory && session.serverId === Servers.Current() ? session : undefined
  }

  const miniWindow = createRuneMiniWindow(context, routed)
  const preferences = createRunePreferences(context)
  const limits = createRuneLimits(
    context,
    routed,
    () => miniWindow.showing() && !Dialog.AnyOpen(),
    undefined,
    undefined,
    createRuneCodex(context, preferences, createResetPicker(context, ui)),
  )
  const mcp = createRuneMcp(context, routed, createRuneMcpPreferenceWriter(context, preferences))
  const restoreMcp = createRuneMcpRestore(context, routed)
  const mcpGroups = createRuneMcpGroups(context, routed)
  const presetLayout = createRunePresetLayout(context, routed, preferences)
  const subagentsPanel = createRuneSubagents(context, routed, (session) => {
    if (Dialog.IsOpen('search-everything')) return true

    const layout = presetLayout.current()
    const visible = miniWindow.showing() ? !Dialog.AnyOpen() : Layout.PanelState('navigator', session.id) === 'visible'

    return visible && layout.sections.subagents && layout.expanded.subagents
  })
  const catalog = createRuneCatalogPreferences(context, routed, preferences, presetLayout)
  const settingsDefaults = createSettingsDefaults(context, routed, preferences, catalog, presetLayout)
  const behavior = createRuneBehaviorSettings(context, routed, preferences, catalog, presetLayout)
  const trust = createRuneSkillTrust(context, routed, preferences, catalog)
  const skillsPanel = createRuneSkills(
    context,
    routed,
    async (session, location) => {
      try {
        await catalog.save(session, { kind: 'recent-skill', location })
      } catch {
        context.services.Toast.Show({ title: 'Could not remember the recent Skill', variant: 'error' })
      }
    },
    trust.trusted,
  )
  const manageGroups = createRuneCatalogGroups(context, routed, preferences, catalog, mcp.panel, skillsPanel)
  const messages = createRuneMessageSource(context, routed)
  const configuration = createRuneConfiguration(context, routed)
  const reviewConfig = createRuneConfigReview(context, routed, configuration.refresh)
  const todoPanel = createRuneTodo(context, ui, routed, messages)
  const codeModePanel = createRuneCodeMode(context, ui, routed, messages)
  const quickActions = createRuneQuickActions(
    context,
    routed,
    presetLayout.snapshot,
    createRuneTranscript(context, routed),
  )
  const manageToolbar = createRuneToolbarManager(context, ui, routed, preferences, catalog, quickActions, skillsPanel)
  const search = createRuneSearch(context, ui, routed, {
    mcp: mcp.panel,
    subagents: subagentsPanel,
    skills: skillsPanel,
    quickActions,
    catalog: presetLayout.snapshot,
    loadCatalog: presetLayout.loadVisible,
    bookmark: catalog.bookmark,
  })
  const settings = () => Layout.OpenSettings('navigator')
  const presets = createRunePresetDialogs(context, ui, routed, preferences, presetLayout, mcp)
  const portable = createRunePortableSettings(context, ui, routed, preferences, presetLayout)
  const actionSettings = createRuneOrderedListSettings(
    context,
    ui,
    routed,
    preferences,
    presetLayout,
    actionListSettings,
  )
  const sectionSettings = createRuneOrderedListSettings(
    context,
    ui,
    routed,
    preferences,
    presetLayout,
    sectionListSettings,
  )
  const startup = createRuneStartup(context, ui, routed, preferences, sectionSettings)
  const codeModeSettings = createRuneCodeModePlacement(context, ui, routed, preferences, presetLayout)
  const filters = {
    skills: context.CreateEditor(),
    mcp: context.CreateEditor(),
    subagents: context.CreateEditor(),
    quick_actions: context.CreateEditor(),
  }
  const catalogChanged = context.CreateSignal()
  const lists = createRuneCatalogLists(() => catalogChanged.Fire())
  let filterSession = routed()
  const sidebarScroll = createSidebarScroll(() => catalogChanged.Fire())
  const initialSections = createRuneStartupSections()
  let mounted = false

  context.Disposing.Connect(sidebarScroll.reset)
  context.services.Server.Connected.Connect(sidebarScroll.reset)

  Sessions.RoutedChanged.Connect(() => {
    const next = routed()

    if (sameRuneSession(filterSession, next)) return

    filterSession = next

    if (mounted) initialSections.finish()

    sidebarScroll.reset()
    lists.reset()

    for (const editor of Object.values(filters)) editor.SetText('')
  })

  function panel(session: Session, width: number, canFloat = false) {
    startup.start()
    presetLayout.loadVisible(session)
    const connections = mcp.panel(session)
    const config = configuration.read(session, connections.rows?.map(({ name }) => name) ?? [])
    const tasks = todoPanel(session)
    const skills = skillsPanel(session)
    const actions = quickActions(session)
    const snapshot = presetLayout.snapshot()
    const layout = presetLayout.panel(session)
    const codeModePlacement = runeCodeModePlacement(snapshot, true)

    if (miniWindow.showing()) initialSections.finish()

    mounted = true
    const visibility = { ...snapshot?.global.actionVisibility, ...snapshot?.worktree?.actionVisibility }

    restoreMcp(session, connections, snapshot)

    return renderSessionPanel(ui, session.title, {
      scroll: sidebarScroll.view(miniWindow.showing()),
      limits: limits.panel(session, behavior.interval()),
      mcp: {
        ...connections,
        modes: config?.modes,
        reviewRouting: (name, mode) => void reviewConfig(session, { name, mode }),
        refresh: () => {
          connections.refresh()
          configuration.refresh()
        },
      },
      todo: {
        ...tasks,
        configured: config?.todo,
        configFailed: config === null,
        setup: () => void reviewConfig(session),
        refresh: () => {
          tasks.refresh()
          configuration.refresh()
        },
      },
      subagents: subagentsPanel(session),
      skills,
      toolbar: runeToolbar(context, ui, session, routed, presetLayout.snapshot, width, actions, skills),
      codeMode: () =>
        codeModePanel(session, snapshot?.worktree?.itemLimits?.code_mode ?? snapshot?.global.itemLimits?.code_mode),
      codeModePlacement,
      actions: actions.filter(({ id }) => visibility[id] !== false),
      filters,
      layout: {
        ...layout,
        setExpanded(id, open) {
          initialSections.dismiss(id, codeModePlacement === 'mcp')
          layout.setExpanded(id, open)
        },
      },
      startup: initialSections.view(layout, codeModePlacement === 'mcp', presetLayout.settled()),
      search,
      settings,
      layoutPresets: () => presets('layout', session),
      mcpPresets: () => presets('mcp', session),
      catalog: {
        skills: new Set(snapshot?.catalog.skills),
        skillGroups: snapshot?.catalog.skillGroups ?? {},
        recentSkills: new Map(snapshot?.catalog.recentSkills.map((path, index) => [path, index])),
        mcp: new Set(snapshot?.catalog.mcp),
        mcpGroups: snapshot?.catalog.mcpGroups ?? {},
        bookmark: (item) => catalog.bookmark(session, item),
        list: lists.scope({ ...snapshot?.global.itemLimits, ...snapshot?.worktree?.itemLimits }),
      },
      mcpGroups: mcpGroups(session, connections),
      mcpPresetName:
        connections.rows && !connections.mutating
          ? matchingMcpPreset(connections.rows, snapshot?.mcp ?? {})
          : undefined,
      float: canFloat ? () => miniWindow.show(session) : undefined,
    })
  }

  context.AddSlot({
    id: 'mini-window',
    at: 'window.overlay',
    render: (_view, props) => {
      const current = miniWindow.overlay(props)

      if (!current) return null

      const contents = panel(current.session, current.panel.rect.width)

      limits.startClock()

      return renderRuneMiniWindow(ui, current.panel, contents)
    },
  })

  const settingsChanged = context.CreateSignal()
  const renderRuneSettings = createRuneSettingsPage(
    () => settingsChanged.Fire(),
    createRuneChangelog(Dialog),
    context.services.App.Version,
    createRuneBugReport(context, ui, version),
    createManagedUpdate(context, version, preferences.update),
  )

  context.AddSettingsPage({
    id: 'navigator',
    title: 'Navigator',
    render: () => {
      const session = routed()

      if (session) presetLayout.loadVisible(session)

      return renderRuneSettings(
        ui,
        version,
        () => System.OpenExternal('https://github.com/St1ggy/opencode-navigator'),
        session && {
          portable: () => portable(session),
          groups: (kind) => void manageGroups(session, kind),
          trust: () => void trust.manage(session),
          guide: () => startup.guide(session),
          toolbar: () => void manageToolbar(session),
          quickActions: () => actionSettings(session),
          sections: () => sectionSettings(session),
          presets: (kind) => presets(kind, session),
          codeMode: () => codeModeSettings(session),
          behavior: behavior.settings(session),
          defaults: settingsDefaults(session),
          placement: miniWindow.settings(session),
          hostSettings: () => {
            if (sameRuneSession(session, routed())) Layout.OpenSettings('general')
          },
        },
      )
    },
  })

  context.AddPanel({
    id: 'navigator',
    title: 'Navigator',
    description: 'Session monitoring',
    mobile: { title: 'Navigator', order: 50, kind: 'drawer' },
    onFocus: limits.startClock,
    onClose: () => {
      if (!miniWindow.showing()) limits.stopClock()
    },
    render: (_view, props) => {
      const session = routed()

      if (!props.active || !session || session.id !== props.sessionId || session.directory !== props.directory)
        return null

      return miniWindow.showing() ? null : panel(session, props.width, miniWindow.canFloat())
    },
  })

  context.AddCommand({
    id: 'open',
    title: 'Open Navigator',
    run() {
      const session = routed()

      if (!session) return false

      miniWindow.dock(session)
    },
  })
  context.AddCommand({ id: 'search', title: 'Search Everything', run: search })
})
