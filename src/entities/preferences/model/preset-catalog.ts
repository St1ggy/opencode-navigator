import type { PreferencesDocument } from './schema'

export function preferencePresetCatalog(user: PreferencesDocument['user']) {
  return {
    layouts: user.layoutPresets ?? {},
    mcp: user.mcpPresets ?? {},
    links: user.workspaceProfiles ?? {},
  }
}
