import { createPreferencePresetActions } from '../../entities/preferences/presets'

import type { RunePresetKind } from '../../features/sidebar-settings/rune'
import type { DesiredMcpStates, SectionLayoutDefault } from '../../shared/config'
import type { RunePresetChange, RunePresetSnapshot } from '../rune-preferences-helper/contract'

type PresetEdit =
  | { operation: 'save'; name: string }
  | { operation: 'update' | 'delete'; name: string }
  | { operation: 'rename'; name: string; replacement: string }
  | { operation: 'link'; name: string; mcp?: string }

export async function chooseRunePresetEdit(
  dialog: DialogService,
  kind: RunePresetKind,
  snapshot: RunePresetSnapshot,
  name?: string,
): Promise<PresetEdit | undefined> {
  const label = kind === 'layout' ? 'layout' : 'MCP'

  if (!name) {
    const value = await dialog.PromptAsync({
      title: `Save ${label} preset`,
      placeholder: 'Preset name',
      confirmLabel: 'Save',
    })

    return value === null ? undefined : { operation: 'save', name: value }
  }

  const operation = await dialog.SelectAsync({
    title: `Manage ${name}`,
    options: [
      { value: 'update', label: `Replace with current ${kind === 'layout' ? 'layout' : 'connections'}` },
      { value: 'rename', label: 'Rename preset' },
      ...(kind === 'layout' ? [{ value: 'link', label: 'Change linked MCP preset' }] : []),
      { value: 'delete', label: 'Delete preset' },
    ],
  })

  if (operation === 'update' || operation === 'delete') {
    const confirmed = await dialog.ConfirmAsync({
      title: operation === 'delete' ? `Delete ${name}?` : `Update ${name}?`,
      body: 'This changes the saved preset. It does not apply the preset to the current session.',
      confirmLabel: operation === 'delete' ? 'Delete' : 'Update',
      destructive: operation === 'delete',
    })

    return confirmed ? { operation, name } : undefined
  }

  switch (operation) {
    case null: {
      return
    }

    case 'rename': {
      const replacement = await dialog.PromptAsync({ title: `Rename ${name}`, initial: name, confirmLabel: 'Rename' })

      return replacement === null ? undefined : { operation, name, replacement }
    }

    case 'link': {
      const linked = snapshot.links[name]
      const value = await dialog.SelectAsync({
        title: `Linked MCP preset for ${name}`,
        value: linked ? `mcp:${linked}` : 'none',
        options: [
          { value: 'none', label: 'No linked preset' },
          ...Object.keys(snapshot.mcp)
            .sort()
            .map((preset) => ({ value: `mcp:${preset}`, label: preset })),
        ],
      })

      return value === null ? undefined : { operation, name, mcp: value === 'none' ? undefined : value.slice(4) }
    }
  }
}

export function runePresetChange(
  kind: RunePresetKind,
  snapshot: RunePresetSnapshot,
  edit: PresetEdit,
  layout: () => SectionLayoutDefault,
  connections: () => DesiredMcpStates,
): RunePresetChange {
  if (edit.operation === 'link') {
    if (edit.mcp && !Object.hasOwn(snapshot.mcp, edit.mcp)) throw new Error('The linked MCP preset no longer exists.')

    return { kind: 'link', layout: edit.name, mcp: edit.mcp }
  }

  let change: RunePresetChange | undefined
  const actions = createPreferencePresetActions({
    load: async () => {},
    requireHydration: () => {},
    layoutPresets: () => snapshot.layouts,
    mcpPresets: () => snapshot.mcp,
    currentLayoutPreset: layout,
    persistLayoutPresets(_next, update) {
      if (update) change = { kind: 'layout', ...update }
    },
    persistMcpPresets(_next, update) {
      change = { kind: 'mcp', ...update }
    },
  })
  const { operation, name } = edit

  switch (operation) {
    case 'save': {
      if (kind === 'layout') actions.saveLayoutPreset(name)
      else actions.saveMcpPreset(name, connections())

      break
    }

    case 'update': {
      if (kind === 'layout') actions.updateLayoutPreset(name)
      else actions.updateMcpPreset(name, connections())

      break
    }

    case 'rename': {
      if (kind === 'layout') actions.renameLayoutPreset(name, edit.replacement)
      else actions.renameMcpPreset(name, edit.replacement)

      break
    }

    case 'delete': {
      if (kind === 'layout') actions.deleteLayoutPreset(name)
      else actions.deleteMcpPreset(name)

      break
    }
  }

  if (!change) throw new Error('The preset no longer exists. Reload Navigator presets.')

  return change
}
