type GroupItem = { key: string; label: string }

export async function chooseRuneGroup(
  dialog: DialogService,
  input: {
    title: string
    items: readonly GroupItem[]
    assignments: Readonly<Record<string, string>>
    current: () => boolean
  },
) {
  const { title, items, assignments, current } = input
  const selection = await dialog.SelectAsync({
    title,
    options: items.map(({ key, label }) => ({ value: key, label })),
  })

  if (!selection || !current()) return

  const item = items.find(({ key }) => key === selection)

  if (!item) return

  const assigned = Object.hasOwn(assignments, item.key) ? assignments[item.key] : undefined
  const choice = await dialog.SelectAsync({
    title: `Group for ${item.label}`,
    value: assigned ? `group:${assigned}` : 'none',
    options: [
      { value: 'none', label: 'No private assignment' },
      ...[...new Set(Object.values(assignments))]
        .sort((left, right) => left.localeCompare(right))
        .map((group) => ({ value: `group:${group}`, label: group })),
      { value: 'new', label: 'Create a group…' },
    ],
  })

  if (!choice || !current()) return

  if (choice !== 'new') return { key: item.key, group: choice === 'none' ? undefined : choice.slice(6) }

  const group = await dialog.PromptAsync({
    title: `New group for ${item.label}`,
    placeholder: 'Group name',
    confirmLabel: 'Save',
  })

  return group?.trim() && current() ? { key: item.key, group: group.trim() } : undefined
}
