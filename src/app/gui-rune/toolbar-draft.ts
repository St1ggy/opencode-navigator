import {
  changeToolbarPins,
  toolbarPinAppearance,
  toolbarPinAppearanceChange,
  toolbarPinIcons,
  toolbarPinKey,
} from '../../entities/preferences/toolbar'
import { ICON_CHOICE_IDS, iconChoiceLabel, isIconChoiceId } from '../../shared/lib/icon-choices'

import { runeQuickActionLabel } from './quick-actions'

import type { ToolbarPin } from '../../entities/preferences/toolbar'
import type { RuneQuickAction } from '../../entities/quick-action/rune'
import type { RuneSkillsPanel } from '../../pages/navigator/rune'

function label(pin: ToolbarPin) {
  return pin.kind === 'skill' ? pin.name : runeQuickActionLabel(pin.id)
}

export function createToolbarDraft(initial: ToolbarPin[], editor: Editor) {
  const expected = JSON.stringify(initial)
  let pins = initial
  let editing: ToolbarPin | undefined
  let serial = 0
  let icons: { id: string; icon: string }[] = []

  function items() {
    return editing
      ? icons.map(({ id, icon }) => ({ id, label: iconChoiceLabel(icon), icons: [icon] }))
      : pins.map((pin) => ({ id: toolbarPinKey(pin), label: pin.text || label(pin), icons: toolbarPinIcons(pin) }))
  }

  function begin(source: ToolbarPin) {
    const appearance = toolbarPinAppearance(source)

    editing = source
    editor.SetText(appearance.text)
    icons = appearance.base.map((icon) => ({ id: `icon-${serial++}`, icon }))
  }

  function keep() {
    if (!editing) return

    const source = editing
    const draft = { ...toolbarPinAppearance(source), base: icons.map((item) => item.icon), text: editor.Text() }
    const previous = pins.includes(source) ? JSON.stringify(source) : undefined

    pins = changeToolbarPins(pins, toolbarPinAppearanceChange(source, draft, previous))
    editing = undefined
  }

  return {
    expected,
    items,
    keep,
    pins: () => pins,
    editing: () => editing && label(editing),
    back() {
      editing = undefined
    },
    order(ids: string[]) {
      if (editing) icons = ids.map((id) => icons.find((item) => item.id === id)!)
      else pins = ids.map((id) => pins.find((pin) => toolbarPinKey(pin) === id)!)
    },
    remove(id: string) {
      if (editing) icons = icons.filter((item) => item.id !== id)
      else pins = changeToolbarPins(pins, { operation: 'remove', key: id })
    },
    async edit(
      dialog: DialogService,
      current: () => boolean,
      actions: readonly RuneQuickAction[],
      skills: RuneSkillsPanel,
      id?: string,
    ) {
      if (editing) {
        const icon = await dialog.SelectAsync({
          title: 'Choose an icon',
          options: ICON_CHOICE_IDS.map((value) => ({ value, label: iconChoiceLabel(value) })),
        })

        if (!current() || !icon || !isIconChoiceId(icon)) return

        if (id) icons = icons.map((item) => (item.id === id ? { id, icon } : item))
        else if (icons.length < 3) icons.push({ id: `icon-${serial++}`, icon })

        return
      }

      if (id) {
        const pin = pins.find((item) => toolbarPinKey(item) === id)

        if (pin) begin(pin)

        return
      }

      const candidates: ToolbarPin[] = actions.map((item) => ({ kind: 'action', id: item.id, icon: 'terminal' }))

      const entries = skills.skills ?? []

      for (const skill of entries) {
        if (skill.path && skills.status === 'ready')
          candidates.push({ kind: 'skill', location: skill.path, name: skill.name, icon: 'book' })
      }
      const choices = new Map(candidates.map((pin) => [toolbarPinKey(pin), pin]))

      for (const pin of pins) choices.delete(toolbarPinKey(pin))

      if (choices.size === 0) throw new Error('No more shortcuts available.')

      const selected = await dialog.SelectAsync({
        title: 'Add shortcut',
        options: [...choices].map(([value, pin]) => ({
          value,
          label: pin.kind === 'skill' ? `${pin.name} (${pin.location})` : label(pin),
        })),
      })
      const source = selected && choices.get(selected)

      if (current() && source) begin(source)
    },
  }
}
