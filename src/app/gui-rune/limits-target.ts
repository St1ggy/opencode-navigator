import { sameRuneSession } from './route'

import type { SelectedModel } from '../../entities/provider-limit/quota'

export type RuneLimitsTarget = { session: Session; model: SelectedModel }

export function runeLimitsTarget(session: Session, selection: ComposerModel | null): RuneLimitsTarget | undefined {
  if (!selection?.providerId || !selection.modelId) return

  return {
    session,
    model: {
      sessionID: session.id,
      providerID: selection.providerId,
      modelID: selection.modelId,
      ...(selection.variant && { variant: selection.variant }),
    },
  }
}

export function sameRuneLimitsTarget(first: RuneLimitsTarget, second: RuneLimitsTarget | undefined) {
  return (
    second !== undefined &&
    sameRuneSession(first.session, second.session) &&
    first.model.providerID === second.model.providerID &&
    first.model.modelID === second.model.modelID &&
    first.model.variant === second.model.variant
  )
}
