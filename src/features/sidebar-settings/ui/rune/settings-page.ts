import { settingsRows } from './settings-rows'

import type { RuneArchiveActions, SettingsSession } from './settings-rows'

const categories = [
  { id: 'layout', label: 'Layout', icon: 'layout-right' },
  { id: 'behavior', label: 'Behavior', icon: 'sliders' },
  { id: 'actions', label: 'Quick Actions', icon: 'terminal' },
  { id: 'skills', label: 'Skills', icon: 'graduation-cap' },
  { id: 'mcp', label: 'MCP', icon: 'mcp' },
  { id: 'presets', label: 'Presets', icon: 'archive' },
  { id: 'about', label: 'About', icon: 'info' },
]

export function createRuneSettingsPage(
  notify: () => void,
  changelog: () => Promise<void>,
  hostVersion: string,
  report: () => void,
  archive?: RuneArchiveActions,
) {
  let selected = 'layout'

  function select(index: number) {
    const category = categories[index]

    if (!category || category.id === selected) return

    selected = category.id
    notify()
  }

  function navigate({ keyName }: UiEvent) {
    const index = categories.findIndex((item) => item.id === selected)
    const count = categories.length

    switch (keyName) {
      case 'Home': {
        return select(0)
      }

      case 'End': {
        return select(count - 1)
      }

      case 'ArrowLeft': {
        return select((index + count - 1) % count)
      }

      case 'ArrowRight': {
        return select((index + 1) % count)
      }
    }
  }

  return (ui: UiLibrary, version: string, openProject: () => void, session?: SettingsSession) => {
    const tabs = ui.tabs({
      key: 'navigator-settings-tabs',
      label: 'Navigator settings categories',
      items: categories.map((item) => ({ ...item, id: `settings-${item.id}` })),
      size: 'small',
      value: `settings-${selected}`,
      onChange: ({ value }) => select(categories.findIndex((item) => `settings-${item.id}` === value)),
    })

    return ui.col({ w: 'full', gap: 12 }, [
      ui.frame(
        {
          key: 'navigator-settings-navigation',
          w: 'full',
          focusable: true,
          label: 'Navigator categories. Use Left, Right, Home or End.',
          keys: ['ArrowLeft', 'ArrowRight', 'Home', 'End'],
          onKey: navigate,
        },
        [ui.row({ w: 'full', scrollX: true }, [tabs])],
      ),
      ui.settingsList(
        { w: 'full' },
        settingsRows(
          selected,
          ui,
          `${version} · OpenCode ${hostVersion}`,
          openProject,
          changelog,
          report,
          session,
          archive,
        ),
      ),
    ])
  }
}
