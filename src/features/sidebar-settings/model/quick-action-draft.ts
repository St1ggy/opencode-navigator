import { QUICK_ACTION_IDS, parseQuickActionOrder } from '../../../shared/config'

import type { QuickActionId, QuickActionVisibility } from '../../../shared/config'

export type QuickActionSettings = { order?: QuickActionId[]; visibility?: QuickActionVisibility }

export function resolveQuickActionDraft(global: QuickActionSettings, worktree?: QuickActionSettings) {
  const order = parseQuickActionOrder(worktree?.order ?? global.order) ?? [...QUICK_ACTION_IDS]
  const visibility = { ...global.visibility, ...worktree?.visibility }

  return { order, visibility }
}

export function quickActionDraftChange(base: ReturnType<typeof resolveQuickActionDraft>, draft: typeof base) {
  const order = draft.order.some((id, index) => id !== base.order[index]) ? draft.order : undefined
  const visibility: QuickActionVisibility = {}

  for (const id of QUICK_ACTION_IDS) {
    const visible = draft.visibility[id] !== false

    if (visible !== (base.visibility[id] !== false)) visibility[id] = visible
  }

  return order || Object.keys(visibility).length > 0 ? { order, visibility } : undefined
}
