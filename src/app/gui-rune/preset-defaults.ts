import {
  configuredDefaultsFromPluginOptions,
  mergeConfiguredDefaults,
  parseConfiguredDefaults,
} from '../../entities/preferences/configuration'
import { NAVIGATOR_PROFILES_RPC_ID } from '../../features/sidebar-settings/rpc-id'
import { parseSectionLayout } from '../../shared/config'

import { runeLocalPreferenceScope } from './route'

import type { RunePresetSnapshot } from '../rune-preferences-helper/contract'

export function runeCodeModePlacement(snapshot: RunePresetSnapshot | undefined, worktree: boolean) {
  return (worktree && snapshot?.worktree?.codeModePlacement) || snapshot?.global.codeModePlacement || 'mcp'
}

export async function runePresetDefaults(
  context: WindowContext,
  session: Session,
  snapshot: RunePresetSnapshot,
): Promise<{ saved: RunePresetSnapshot; snapshot: RunePresetSnapshot; warning?: string }> {
  const { Server } = context.services
  const options = configuredDefaultsFromPluginOptions(context.options)
  let defaults = options
  let warning: string | undefined

  try {
    const reply = await Server.RpcAsync(
      NAVIGATOR_PROFILES_RPC_ID,
      'defaults',
      { sessionID: session.id },
      { server: session.serverId, directory: session.directory, timeout: 5 },
    )

    if (!reply.ok || typeof reply.json?.output !== 'string') throw new Error('Configured defaults unavailable')

    const data = JSON.parse(reply.json.output) as { defaults: unknown; warnings?: string[] }

    defaults = mergeConfiguredDefaults(options, parseConfiguredDefaults(data.defaults))
    warning = data.warnings?.[0]
  } catch {
    warning = 'The selected server could not load Navigator configuration. Refresh to retry.'
  }

  const persistence = snapshot.worktree?.persistMcp ?? snapshot.global.persistMcp
  const permitsRestore = persistence ?? (!warning && defaults.behavior?.persistMcp !== false)
  const states = { ...defaults.desiredMcpStates, ...snapshot.global.states }
  let restoreMcp: RunePresetSnapshot['restoreMcp']

  if (session.serverId === 'local') {
    if (permitsRestore) restoreMcp = { ...(warning ? snapshot.global.states : states), ...snapshot.worktree?.states }
  } else if (runeLocalPreferenceScope(session, context.services.Servers) && snapshot.worktree?.persistMcp === true) {
    // A global default must never activate connections on a remote server.
    restoreMcp = snapshot.worktree.states
  }

  return {
    saved: snapshot,
    snapshot: {
      ...snapshot,
      layouts: { ...defaults.layoutPresets, ...snapshot.layouts },
      mcp: { ...defaults.mcpPresets, ...snapshot.mcp },
      links: { ...defaults.workspaceProfiles, ...snapshot.links },
      global: {
        toolbarOverflow: snapshot.global.toolbarOverflow ?? defaults.behavior?.toolbarOverflow,
        layout: parseSectionLayout(mergeConfiguredDefaults(defaults, { layout: snapshot.global.layout }).layout),
        persistMcp: snapshot.global.persistMcp ?? defaults.behavior?.persistMcp,
        limitsRefreshMinutes: snapshot.global.limitsRefreshMinutes ?? defaults.behavior?.limitsRefreshMinutes,
        states,
        actionOrder: snapshot.global.actionOrder ?? defaults.behavior?.quickActionOrder,
        actionVisibility: { ...defaults.behavior?.quickActionVisibility, ...snapshot.global.actionVisibility },
        itemLimits: { ...defaults.behavior?.sectionItemLimits, ...snapshot.global.itemLimits },
        codeModePlacement: snapshot.global.codeModePlacement ?? defaults.behavior?.codeModePlacement,
      },
      catalog: { ...snapshot.catalog, mcpGroups: { ...defaults.mcpServerGroups, ...snapshot.catalog.mcpGroups } },
      restoreMcp,
    },
    warning,
  }
}
