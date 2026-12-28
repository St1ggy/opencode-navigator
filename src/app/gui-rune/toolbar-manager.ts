import { renderRunePinManager } from '../../features/pinned-toolbar/rune'

import { createRuneListOrder } from './list-order'
import { sameRuneSession } from './route'
import { createToolbarDraft } from './toolbar-draft'

import type { createRuneCatalogPreferences } from './catalog-preferences'
import type { createRunePreferences } from './preferences'
import type { createRuneQuickActions } from './quick-actions'
import type { createRuneSkills } from './skills'

export function createRuneToolbarManager(
  context: WindowContext,
  ui: UiLibrary,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  catalog: ReturnType<typeof createRuneCatalogPreferences>,
  actions: ReturnType<typeof createRuneQuickActions>,
  skills: ReturnType<typeof createRuneSkills>,
) {
  const { Dialog, Sessions, Server, Layout, Toast } = context.services
  const changed = context.CreateSignal()
  const editor = context.CreateEditor()
  const id = 'toolbar-manager'
  let active: ReturnType<typeof createView> | undefined
  let loading = false
  let serial = 0

  function close() {
    active = undefined

    if (Dialog.IsOpen(id)) Dialog.Close()
  }

  function createView(session: Session, revision: number, draft: ReturnType<typeof createToolbarDraft>) {
    let busy = false
    let message: string | undefined
    const token = ++serial
    const current = () =>
      active?.token === token && catalog.revision() === revision && sameRuneSession(session, routed())
    const order = createRuneListOrder<string>({
      label: (key) => draft.items().find((item) => item.id === key)?.label ?? key,
      order: () => draft.items().map((item) => item.id),
      update: draft.order,
      notify: () => changed.Fire(),
      focus: (key) =>
        task.defer(() => {
          if (current()) Layout.Focus(`reorder-${key}`)
        }),
    })

    async function run(action: () => Promise<void>) {
      if (!current() || busy) return

      busy = true
      message = undefined
      order.clear()
      changed.Fire()
      try {
        await action()
      } catch (error) {
        message = error instanceof Error ? error.message : 'Could not save toolbar. Reopen to retry.'
      } finally {
        busy = false

        if (current()) changed.Fire()
      }
    }

    function render() {
      const label = draft.editing()
      const editable = () => current() && !busy && label === draft.editing()

      return renderRunePinManager(ui, {
        items: draft.items(),
        editor: label ? editor : undefined,
        label,
        busy,
        message,
        group: `toolbar-${token}-${label ? 'icons' : 'pins'}`,
        announcement: order.announcement(),
        picked: order.picked(),
        changed: JSON.stringify(draft.pins()) !== draft.expected,
        pick: (key) => editable() && order.pick(key),
        key: (key, name) => editable() && order.move(key, name),
        drop: (from, to, placement) => editable() && order.drop(from, to, placement),
        edit: (key) => void run(() => draft.edit(Dialog, current, actions(session), skills(session), key)),
        remove(key) {
          if (!editable()) return

          order.clear()
          draft.remove(key)
          changed.Fire()
        },
        back() {
          if (!editable()) return

          if (!label) return close()

          draft.back()
          order.clear()
          message = undefined
          changed.Fire()
        },
        save: () =>
          void run(async () => {
            if (label) return draft.keep()

            const saved = await catalog.save(
              session,
              { kind: 'toolbar', expected: draft.expected, pins: draft.pins() },
              revision,
            )

            if (saved && current()) close()
          }),
      })
    }

    return { token, render, current }
  }

  context.AddDialog({
    id,
    title: 'Pinned toolbar',
    size: 'large',
    render: () => active?.render() ?? null,
    onDismiss: () => {
      active = undefined
    },
  })
  Sessions.RoutedChanged.Connect(() => {
    if (active && !active.current()) close()
  })
  Server.Connected.Connect(close)
  context.Disposing.Connect(close)

  return async (session: Session) => {
    if (loading || Dialog.AnyOpen()) return

    const revision = catalog.revision()

    loading = true
    try {
      const snapshot = await preferences.read()

      if (revision !== catalog.revision() || !sameRuneSession(session, routed()) || Dialog.AnyOpen()) return

      active = createView(session, revision, createToolbarDraft(snapshot.catalog.pins ?? [], editor))
      Dialog.Open(id)
    } catch {
      Toast.Show({ title: 'Could not load pinned shortcuts.', variant: 'error' })
    } finally {
      loading = false
    }
  }
}
