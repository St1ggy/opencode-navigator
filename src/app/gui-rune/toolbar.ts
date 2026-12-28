import { createPinnedToolbarModel, renderRuneToolbar } from '../../features/pinned-toolbar/rune'

import { runeQuickActionLabel } from './quick-actions'
import { sameRuneSession } from './route'

import type { RuneQuickAction } from '../../entities/quick-action/rune'
import type { RuneSkillsPanel } from '../../pages/navigator/rune'
import type { RunePresetSnapshot } from '../rune-preferences-helper/contract'

export function runeToolbar(
  context: WindowContext,
  ui: UiLibrary,
  session: Session,
  routed: () => Session | undefined,
  snapshot: () => RunePresetSnapshot | undefined,
  width: number,
  actions: readonly RuneQuickAction[],
  skills: RuneSkillsPanel,
) {
  const { Dialog, Toast } = context.services
  const prefs = snapshot()
  const current = () => sameRuneSession(session, routed()) && snapshot() === prefs
  const wrap = (prefs?.worktree?.toolbarOverflow ?? prefs?.global.toolbarOverflow) === 'wrap'
  const model = createPinnedToolbarModel({
    pins: () => (current() ? (prefs?.catalog.pins ?? []) : []),
    action(id) {
      const item = actions.find((action) => action.id === id)

      return {
        label: item?.label ?? runeQuickActionLabel(id),
        reason: item?.disabled ?? (item?.run ? undefined : 'Action unavailable'),
      }
    },
    skill(pin) {
      const matches = skills.skills?.filter((item) => item.path === pin.location && item.name === pin.name)

      if (!skills.writable || matches?.length !== 1) return { reason: 'Skill source unavailable or ambiguous' }

      const [item] = matches

      return { skill: { ...item, location: pin.location, content: item.content ?? '' } }
    },
    runAction: (id) => actions.find((item) => item.id === id)?.run?.(),
    runSkill(skill) {
      const source = skills.skills?.find(
        (item) => item.id === skill.id && item.path === skill.location && item.name === skill.name,
      )

      if (source) void skills.activate(source)
    },
    unavailable: (label, reason) => Toast.Show({ title: `${label}: ${reason}`, variant: 'error' }),
  })

  return renderRuneToolbar(ui, model, width, wrap, async (items) => {
    if (!current() || Dialog.AnyOpen()) return

    const selected = await Dialog.SelectAsync({
      title: 'Pinned shortcuts',
      options: items.map(({ key, label }) => ({ value: key, label })),
    })

    if (selected && current() && items.some((item) => item.key === selected)) model.run(selected)
  })
}
