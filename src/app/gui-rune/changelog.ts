import { parseChangelog } from '../../entities/navigator-release/model'

declare const __NAVIGATOR_CHANGELOG__: string

export function createRuneChangelog(dialog: DialogService) {
  const entries = parseChangelog(__NAVIGATOR_CHANGELOG__).filter((entry) => entry.changes.length > 0)
  let open = false

  return async () => {
    if (open || dialog.AnyOpen()) return

    open = true
    try {
      while (entries.length > 0) {
        const selected = await dialog.SelectAsync({
          title: 'Navigator changelog',
          options: entries.map(({ version }) => ({ value: version, label: `Navigator ${version}` })),
        })
        const entry = entries.find(({ version }) => version === selected)

        if (!entry) return

        await dialog.AlertAsync({
          title: `Navigator ${entry.version}`,
          body: entry.changes.map((change) => `• ${change}`).join('\n\n'),
        })
      }
    } finally {
      open = false
    }
  }
}
