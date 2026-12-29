import { version } from '../../../package.json'
import { parsePortableSettings, preferencePresetCatalog } from '../../entities/preferences/presets'
import { parseLimitsRefreshMinutes, parseSectionItemLimits, parseSectionLayout } from '../../shared/config'
import { createMainPreferencesHandlers, desktopPreferencesStore } from '../gui/adapters/main-preferences'
import { installNavigator } from '../navigator-install/service'

import { runeCodexRequest } from './codex'
import { connectionStateUpdate } from './connection-states'

import type { PreferencesDocument, PreferencesUpdate } from '../../entities/preferences/model'
import type { UpdateRequest } from '../navigator-install/contract'
import type { RunePreferencesRequest, RunePresetChange, RunePresetScope, RunePresetSnapshot } from './contract'

const requestLimit = 1_000_000

function projectScope(scope: PreferencesDocument['global']): RunePresetScope {
  return {
    layout: scope.layout,
    toolbarOverflow: scope.behavior?.toolbarOverflow,
    persistMcp: scope.behavior?.persistMcp,
    limitsRefreshMinutes: scope.behavior?.limitsRefreshMinutes,
    states: scope.mcp,
    revision: JSON.stringify({ layout: scope.layout, mcp: scope.mcp, behavior: scope.behavior }),
    actionOrder: scope.behavior?.quickActionOrder,
    actionVisibility: scope.behavior?.quickActionVisibility,
    itemLimits: scope.behavior?.sectionItemLimits,
    codeModePlacement: scope.behavior?.codeModePlacement,
  }
}

function preferenceTarget(scope: string): NonNullable<PreferencesUpdate['target']> {
  if (typeof scope !== 'string' || !scope) throw new Error('Invalid preference scope')

  return scope === 'global' ? { kind: 'global' } : { kind: 'worktree', key: scope }
}

function toolbarOverflow(change: Extract<RunePresetChange, { kind: 'toolbar-overflow' }>): PreferencesUpdate {
  const { scope, expectedScope, value } = change

  if (typeof expectedScope !== 'string' || !expectedScope || (value !== 'wrap' && value !== 'menu'))
    throw new Error('Invalid toolbar overflow')

  return { target: preferenceTarget(scope), expectedScope, behavior: { toolbarOverflow: value } }
}

function sectionPreferences(change: Extract<RunePresetChange, { kind: 'sections' }>): PreferencesUpdate {
  const layout = parseSectionLayout(change.layout)
  const sectionItemLimits = parseSectionItemLimits(change.itemLimits)

  if (
    (!layout && (!change.itemLimits || change.layout !== undefined)) ||
    typeof change.expectedScope !== 'string' ||
    !change.expectedScope
  )
    throw new Error('Invalid section settings')

  if (
    change.itemLimits !== undefined &&
    (Object.keys(sectionItemLimits).length === 0 ||
      Object.keys(change.itemLimits).length !== Object.keys(sectionItemLimits).length ||
      sectionItemLimits.lsp !== undefined ||
      sectionItemLimits.limits !== undefined)
  )
    throw new Error('Invalid section item limits')

  return {
    target: preferenceTarget(change.scope),
    expectedScope: change.expectedScope,
    layout,
    ...(change.itemLimits && { behavior: { sectionItemLimits } }),
  }
}

function clearTrust(expected: string): PreferencesUpdate {
  if (typeof expected !== 'string' || !expected) throw new Error('Missing trust revision')

  return { expectedTrust: expected, user: { clearSkillConfirmations: true } }
}

function changePreferences(change: RunePresetChange): PreferencesUpdate {
  if (change.kind === 'quick-actions') return quickActionPreferences(change)

  if (change.kind === 'code-mode-placement') return codeModePreferences(change)

  if (change.kind === 'limits-refresh' || change.kind === 'remember-mcp') return behaviorPreferences(change)

  switch (change.kind) {
    case 'clear-trust': {
      return clearTrust(change.expected)
    }

    case 'restore': {
      const { scope, expectedScope, area } = change

      if (typeof expectedScope !== 'string' || !expectedScope || !['layout', 'behavior', 'mcp'].includes(area))
        throw new Error('Invalid settings reset')

      return {
        target: preferenceTarget(scope),
        expectedScope,
        clearLayout: area === 'layout',
        clearBehavior: area === 'behavior',
        clearMcp: area === 'mcp',
      }
    }

    case 'toolbar': {
      return { user: { toolbarDraft: { expected: change.expected, pins: change.pins } } }
    }

    case 'toolbar-overflow': {
      return toolbarOverflow(change)
    }

    case 'sections': {
      return sectionPreferences(change)
    }

    case 'layout': {
      const { name, layout, previousName } = change

      return { user: { layoutPreset: { name, layout, previousName } } }
    }

    case 'mcp': {
      const { operation, name } = change

      if (operation === 'rename') return { user: { mcpPreset: { operation, name, previousName: change.previousName } } }

      if (operation === 'delete') return { user: { mcpPreset: { operation, name } } }

      return { user: { mcpPreset: { operation, name, states: change.states } } }
    }

    case 'link': {
      return { user: { workspaceProfile: { layout: change.layout, mcp: change.mcp } } }
    }

    case 'connection-states': {
      return connectionStateUpdate(change, preferenceTarget(change.scope))
    }

    case 'portable': {
      return portablePreferences(change)
    }

    case 'bookmark': {
      const { item, favorite } = change

      if (typeof item.key !== 'string' || !item.key || typeof favorite !== 'boolean')
        throw new Error('Invalid bookmark')

      if (item.kind === 'skill') return { user: { favoriteSkill: { location: item.key, favorite } } }

      if (item.kind === 'mcp') return { user: { favoriteMcpServer: { name: item.key, favorite } } }

      if (item.kind === 'action') return { user: { favoriteQuickAction: { id: item.key, favorite } } }

      throw new Error('Unknown bookmark type')
    }

    case 'group': {
      const { item, group } = change

      if (typeof item.key !== 'string' || !item.key.trim() || (group !== undefined && typeof group !== 'string'))
        throw new Error('Invalid group assignment')

      if (item.kind === 'skill') return { user: { skillGroup: { location: item.key, group } } }

      if (item.kind === 'mcp') return { user: { mcpServerGroup: { name: item.key, group } } }

      throw new Error('Unknown group type')
    }

    case 'skill-trust': {
      const { location, skipped } = change

      if (
        typeof location !== 'string' ||
        !location.trim() ||
        typeof skipped !== 'boolean' ||
        (skipped && !/^(?:\/|[a-z]:[\\/])/i.test(location))
      )
        throw new Error('Invalid Skill source')

      return { user: { skillConfirmation: { location, skipped } } }
    }

    case 'recent-skill': {
      if (typeof change.location !== 'string' || !change.location.trim()) throw new Error('Invalid Skill source')

      return { user: { recentSkill: change.location } }
    }
  }

  throw new Error('Unknown preference operation')
}

function behaviorPreferences(
  change: Extract<RunePresetChange, { kind: 'limits-refresh' | 'remember-mcp' }>,
): PreferencesUpdate {
  const { expectedScope, scope } = change

  if (typeof expectedScope !== 'string' || !expectedScope) throw new Error('Missing settings revision')

  const target = preferenceTarget(scope)

  if (change.kind === 'remember-mcp' && typeof change.value === 'boolean')
    return { target, expectedScope, behavior: { persistMcp: change.value } }

  if (change.kind === 'limits-refresh' && parseLimitsRefreshMinutes(change.value))
    return { target, expectedScope, behavior: { limitsRefreshMinutes: change.value } }

  throw new Error('Invalid behavior setting')
}

function quickActionPreferences(change: Extract<RunePresetChange, { kind: 'quick-actions' }>): PreferencesUpdate {
  if (typeof change.expectedScope !== 'string' || !change.expectedScope || !change.visibility)
    throw new Error('Invalid Quick Action settings')

  return {
    target: preferenceTarget(change.scope),
    expectedScope: change.expectedScope,
    behavior: { quickActionOrder: change.order, quickActionVisibility: change.visibility },
  }
}

function codeModePreferences(change: Extract<RunePresetChange, { kind: 'code-mode-placement' }>): PreferencesUpdate {
  const { expectedScope, scope, value } = change

  if (typeof expectedScope !== 'string' || !expectedScope || (value !== 'mcp' && value !== 'section'))
    throw new Error('Invalid Code Mode placement')

  return { target: preferenceTarget(scope), expectedScope, behavior: { codeModePlacement: value } }
}

function portablePreferences(change: Extract<RunePresetChange, { kind: 'portable' }>): PreferencesUpdate {
  const { expectedScope, scope, source } = change

  if (typeof expectedScope !== 'string' || !expectedScope || typeof source !== 'string')
    throw new Error('Invalid portable settings preview')

  const { settings } = parsePortableSettings(source)

  return {
    target: preferenceTarget(scope),
    expectedScope,
    ...(settings.layout && { layout: settings.layout, clearLayout: true }),
    ...(settings.mcp && { mcp: { states: settings.mcp }, clearMcp: true }),
    ...(settings.behavior && { behavior: settings.behavior }),
  }
}

async function main() {
  let input = ''
  const guardedReset = process.argv[2] === '--guarded-reset'

  process.stdin.setEncoding('utf8')
  const chunks = process.stdin[Symbol.asyncIterator]()

  while (true) {
    const chunk = await chunks.next()

    if (chunk.done) break

    input += chunk.value

    if (input.length > requestLimit) throw new Error('Preferences request too large')

    if (guardedReset && input.endsWith('\n')) break
  }

  if (process.argv[2] === '--navigator-update' && !guardedReset) {
    const update = JSON.parse(input) as UpdateRequest
    const result = await installNavigator(version, update, (message) =>
      process.stdout.write(`${JSON.stringify({ message })}\n`),
    )

    process.stdout.write(`${JSON.stringify({ result })}\n`)

    return
  }

  const request = JSON.parse(input) as RunePreferencesRequest
  const store = desktopPreferencesStore()

  if (guardedReset) {
    if (request.operation !== 'codex' || request.action !== 'consume') throw new Error('Invalid guarded operation')

    const result = await runeCodexRequest(request, store, undefined, async () => {
      process.stdout.write('verify\n')
      const reply = await chunks.next()

      return !reply.done && reply.value === 'yes\n'
    })

    process.stdout.write(`${JSON.stringify(result)}\n`)

    return
  }

  if (request.operation === 'startup') {
    const startup = await store.claimStartup(version)

    process.stdout.write(JSON.stringify(startup))

    return
  }

  if (request.operation === 'codex') {
    process.stdout.write(JSON.stringify(await runeCodexRequest(request, store)))

    return
  }

  if (request.operation === 'change') {
    const guarded = ![
      'restore',
      'clear-trust',
      'portable',
      'bookmark',
      'group',
      'recent-skill',
      'skill-trust',
      'quick-actions',
      'sections',
      'toolbar',
      'toolbar-overflow',
      'code-mode-placement',
      'limits-refresh',
      'remember-mcp',
    ].includes(request.change.kind)

    if (guarded && (typeof request.expectedPresets !== 'string' || !request.expectedPresets))
      throw new Error('Missing preset guard')

    const handlers = createMainPreferencesHandlers(store)
    const change = changePreferences(request.change)
    const expectedPresets = guarded ? request.expectedPresets : undefined

    await handlers.update(
      { change: JSON.stringify({ ...change, expectedPresets }) },
      { signal: AbortSignal.timeout(6000) },
    )
    process.stdout.write('true')

    return
  }

  if (request.operation !== 'read' || (request.scope !== undefined && typeof request.scope !== 'string'))
    throw new Error('Invalid preferences request')

  const document = await store.load()
  const worktree =
    request.scope && Object.hasOwn(document.worktrees, request.scope) ? document.worktrees[request.scope] : undefined
  const snapshot: RunePresetSnapshot = {
    ...preferencePresetCatalog(document.user),
    global: projectScope(document.global),
    worktree: worktree && projectScope(worktree),
    catalog: {
      pins: document.user.toolbarPins ?? [],
      trustedSkills: document.user.skippedSkillConfirmations ?? [],
      skills: document.user.favoriteSkills ?? [],
      skillGroups: document.user.skillGroups ?? {},
      recentSkills: document.user.recentSkills ?? [],
      mcp: document.user.favoriteMcpServers ?? [],
      mcpGroups: document.user.mcpServerGroups ?? {},
      actions: document.user.favoriteQuickActions ?? [],
    },
  }

  process.stdout.write(JSON.stringify(snapshot))
}

// eslint-disable-next-line unicorn/prefer-top-level-await -- The helper is bundled as CommonJS.
void main().catch(() => {
  process.stderr.write('Navigator could not read or update preset preferences.')
  process.exitCode = 1
})
