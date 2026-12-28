import { renderResetCards } from '../../features/provider-limits/rune'

import type { BankedResetCredit } from '../../entities/provider-limit/quota'

export function createResetPicker(context: WindowContext, ui: UiLibrary) {
  const { Dialog, Sessions, Server } = context.services
  const changed = context.CreateSignal()
  const id = 'navigator-reset-credits'
  let render: (() => UiNode) | undefined
  let resolve: ((credit?: BankedResetCredit) => void) | undefined

  function finish(credit?: BankedResetCredit) {
    const done = resolve

    if (!done) return

    resolve = undefined
    render = undefined

    if (Dialog.IsOpen(id)) Dialog.Close()

    done(credit)
  }

  context.AddDialog({
    id,
    title: 'Banked Resets',
    size: 'large',
    render: () => render?.() ?? null,
    onDismiss: () => finish(),
  })
  Sessions.RoutedChanged.Connect(() => finish())
  Server.Connected.Connect(() => finish())
  context.Disposing.Connect(() => finish())

  return (credits: readonly BankedResetCredit[], summary: string, disabled: boolean) =>
    new Promise<BankedResetCredit | undefined>((done) => {
      const expanded = new Set<string>()
      const toggle = (key: string) => {
        if (!expanded.delete(key)) expanded.add(key)

        changed.Fire()
      }

      resolve = done
      render = () => renderResetCards(ui, credits, summary, expanded, toggle, finish, disabled)
      Dialog.Open(id)
    })
}
