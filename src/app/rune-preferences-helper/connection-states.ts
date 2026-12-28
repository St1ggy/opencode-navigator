import type { PreferencesUpdate } from '../../entities/preferences/model'
import type { RunePresetChange } from './contract'

export function connectionStateUpdate(
  change: Extract<RunePresetChange, { kind: 'connection-states' }>,
  target: NonNullable<PreferencesUpdate['target']>,
): PreferencesUpdate {
  const { scope, states, expectedScope } = change

  // The reducer compares this same revision under the preferences lock.
  if (
    scope.startsWith('[') &&
    (typeof expectedScope !== 'string' || JSON.parse(expectedScope)?.behavior?.persistMcp !== true)
  )
    throw new Error('Remote MCP persistence is not enabled for this Worktree.')

  return { target, expectedScope, mcp: { states } }
}
