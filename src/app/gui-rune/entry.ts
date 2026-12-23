/* eslint-disable typescript/no-require-imports, unicorn/prefer-module -- Rune loads CommonJS in its sandbox. */
import { version } from '../../../package.json'
import { renderRuneSettings } from '../../features/sidebar-settings/rune'
import { renderRuneMiniWindow, renderSessionPanel } from '../../pages/navigator/rune'

import { createRuneCodeMode } from './code-mode'
import { createRuneLimits } from './limits'
import { createRuneMcp } from './mcp'
import { createRuneMessageSource } from './message-source'
import { createRuneMiniWindow } from './mini-window'
import { createRuneQuickActions } from './quick-actions'
import { createRuneSearch } from './search'
import { createRuneSkills } from './skills'
import { createRuneSubagents } from './subagents'
import { createRuneTodo } from './todo'

const plugin = require('@opencode/plugin')
const ui = require('@opencode/ui')

module.exports = plugin.defineWindow((context) => {
  const { Dialog, Layout, Servers, Sessions, System } = context.services

  function routed() {
    const session = Sessions.Routed()

    return session?.directory && session.serverId === Servers.Current() ? session : undefined
  }

  const miniWindow = createRuneMiniWindow(context, routed)
  const limits = createRuneLimits(context, routed, () => miniWindow.showing() && !Dialog.AnyOpen())
  const mcp = createRuneMcp(context, routed)
  const subagentsPanel = createRuneSubagents(context, routed)
  const skillsPanel = createRuneSkills(context, routed)
  const messages = createRuneMessageSource(context, routed)
  const todoPanel = createRuneTodo(context, ui, routed, messages)
  const codeModePanel = createRuneCodeMode(context, ui, routed, messages)
  const quickActions = createRuneQuickActions(context, routed)
  const search = createRuneSearch(context, ui, routed, {
    mcp: mcp.panel,
    subagents: subagentsPanel,
    skills: skillsPanel,
    quickActions,
  })
  const settings = () => Layout.OpenSettings('navigator')

  function panel(session: Session, canFloat = false) {
    return renderSessionPanel(ui, session.title, {
      limits: limits.panel(session),
      mcp: mcp.panel(session),
      todo: todoPanel(session),
      subagents: subagentsPanel(session),
      skills: skillsPanel(session),
      codeMode: codeModePanel(session),
      actions: quickActions(session),
      search,
      settings,
      float: canFloat ? () => miniWindow.show(session) : undefined,
    })
  }

  context.AddSlot({
    id: 'mini-window',
    at: 'window.overlay',
    render: (_view, props) => {
      const current = miniWindow.overlay(props)

      if (!current) return null

      const contents = panel(current.session)

      limits.startClock()

      return renderRuneMiniWindow(ui, current.panel, contents)
    },
  })

  context.AddSettingsPage({
    id: 'navigator',
    title: 'Navigator',
    render: () =>
      renderRuneSettings(ui, version, () => System.OpenExternal('https://github.com/St1ggy/opencode-navigator')),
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

      return miniWindow.showing() ? null : panel(session, miniWindow.canFloat())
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
