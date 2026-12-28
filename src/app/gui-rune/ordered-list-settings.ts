import { renderRuneOrderedListSettings } from '../../features/sidebar-settings/rune'

import { createRuneListOrder } from './list-order'
import { runePresetDefaults } from './preset-defaults'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { RunePresetChange, RunePresetScope, RunePresetSnapshot } from '../rune-preferences-helper/contract'
import type { createRunePreferences } from './preferences'
import type { createRunePresetLayout } from './preset-layout'

type Scope = 'global' | 'worktree'
type Options = Awaited<ReturnType<typeof runePresetDefaults>>
type Values<Id extends string> = {
  order: Id[]
  visibility: Partial<Record<Id, boolean>>
  expanded?: Partial<Record<Id, boolean>>
  limits?: Partial<Record<Id, number>>
}
export type ListSettings<Id extends string, Change extends object> = {
  prefix: string
  name: string
  hint: string
  label(id: Id): string
  resolve(snapshot: RunePresetSnapshot, scope: Scope): Values<Id>
  difference(base: Values<Id>, next: Values<Id>): Change | undefined
  change(scope: string, expectedScope: string, change: Change, saved?: RunePresetScope): RunePresetChange
}
type ListView<Draft> = {
  session: Session
  worktree?: string
  scope: Scope
  busy: boolean
  version: number
  message?: string
  prefs?: Options
  drafts: Partial<Record<Scope, Draft>>
}
export function createRuneOrderedListSettings<Id extends string, Change extends object>(
  context: WindowContext,
  ui: UiLibrary,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  layout: ReturnType<typeof createRunePresetLayout>,
  config: ListSettings<Id, Change>,
) {
  type Draft = { base: Values<Id>; values: Values<Id> }
  type View = ListView<Draft>
  const { name, prefix, difference } = config
  const dialogID = `${prefix}s-settings`

  function draftFor(snapshot: RunePresetSnapshot, scope: Scope): Draft {
    const base = config.resolve(snapshot, scope)

    return { base, values: config.resolve(snapshot, scope) }
  }
  const { Dialog, Layout, Server, Sessions } = context.services
  const changed = context.CreateSignal()
  let view: View | undefined
  let version = 0
  const current = (target: View) => view === target && sameRuneSession(target.session, routed())
  const draft = () => view?.drafts[view.scope]
  const close = () => {
    view = undefined
    order.clear()

    if (Dialog.IsOpen(dialogID)) Dialog.Close()
  }
  const order = createRuneListOrder<Id>({
    label: config.label,
    order: () => draft()?.values.order ?? [],
    update: (next) => {
      const selection = draft()

      if (selection) selection.values.order = next
    },
    notify: () => changed.Fire(),
    focus(id) {
      const target = view
      const token = target?.version

      task.defer(() => {
        if (target && current(target) && token === target.version) Layout.Focus(`reorder-${id}`)
      })
    },
  })

  Sessions.RoutedChanged.Connect(() => {
    if (view && !current(view)) close()
  })
  Server.Connected.Connect(close)
  context.Disposing.Connect(close)

  async function run(target: View, action: () => Promise<void>) {
    if (target.busy || !current(target)) return

    target.busy = true
    target.message = undefined
    order.clear()
    changed.Fire()
    try {
      await action()
    } catch (error) {
      if (current(target)) target.message = error instanceof Error ? error.message : `${name} settings unavailable.`
    } finally {
      target.busy = false

      if (current(target)) changed.Fire()
    }
  }

  async function read(target: View) {
    const saved = await preferences.read(target.worktree)
    const prefs = await runePresetDefaults(context, target.session, saved)

    if (current(target)) return prefs
  }

  async function reload(target: View) {
    const hasChanges = Object.values(target.drafts).some(({ base, values }) => difference(base, values))

    if (
      hasChanges &&
      !(await Dialog.ConfirmAsync({ title: `Discard unsaved changes to ${name}?`, confirmLabel: 'Reload' }))
    )
      return

    await run(target, async () => {
      const prefs = await read(target)

      if (!prefs) return

      target.prefs = prefs
      target.drafts = {}
      target.version = ++version
      layout.setDefaults(target.session, prefs.snapshot)
    })
  }

  async function save(target: View, selected: Draft, change: Change) {
    const scope = target.scope
    const key = scope === 'global' ? 'global' : target.worktree

    if (!key) return

    const revision = target.prefs?.saved[scope]?.revision ?? '{}'

    await run(target, async () => {
      const fresh = await read(target)

      if (!fresh) return

      if (
        (fresh.saved[scope]?.revision ?? '{}') !== revision ||
        difference(selected.base, draftFor(fresh.snapshot, scope).base)
      )
        throw new Error(`${name} settings changed. Reload before saving.`)

      const update = config.change(key, revision, change, fresh.saved[scope])

      await preferences.change(update)

      if (!current(target)) return

      delete target.drafts[scope]

      target.prefs = undefined
      const prefs = await read(target).catch(() => {})

      if (!current(target)) return

      if (!prefs) throw new Error(`${name} saved, but the settings could not be refreshed. Reload to continue.`)

      target.prefs = prefs

      if (update.kind === 'sections' && update.layout) layout.reload(target.session, prefs.snapshot, scope)
      else layout.setDefaults(target.session, prefs.snapshot)

      target.message = `${name} saved for ${scope === 'global' ? 'Global' : 'Worktree'}.`
    })
  }

  context.AddDialog({
    id: dialogID,
    title: `${name} settings`,
    size: 'large',
    onDismiss() {
      view = undefined
      order.clear()
    },
    render() {
      const target = view

      if (!target || !current(target)) return null

      const snapshot = target.prefs?.snapshot
      const selected = snapshot && (target.drafts[target.scope] ??= draftFor(snapshot, target.scope))
      const change = selected && difference(selected.base, selected.values)
      const token = target.version
      const editable = () => current(target) && !target.busy && token === target.version && Boolean(selected)

      return renderRuneOrderedListSettings<Id>(ui, {
        prefix,
        name,
        hint: config.hint,
        scope: target.scope,
        worktree: Boolean(target.worktree),
        busy: target.busy,
        ready: Boolean(selected),
        changed: Boolean(change),
        dragGroup: `${prefix}-order-${token}`,
        items:
          selected?.values.order.map((id) => ({
            id,
            label: config.label(id),
            expanded: selected.values.expanded?.[id],
            limit: selected.values.limits?.[id],
          })) ?? [],
        expand(id, checked) {
          if (!editable() || !selected?.values.expanded) return

          selected.values.expanded[id] = checked
          changed.Fire()
        },
        async editLimit(id) {
          if (!editable() || !selected?.values.limits) return

          const text = await Dialog.PromptAsync({
            title: `${config.label(id)} item limit (0 for all)`,
            initial: String(selected.values.limits[id]),
            confirmLabel: 'Set limit',
          })

          if (text == null || !editable() || selected !== draft()) return

          if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
            target.message = 'Enter a whole number, 0 or greater.'
          } else {
            selected.values.limits[id] = Number(text)
            target.message = undefined
          }

          changed.Fire()
        },
        visibility: selected?.values.visibility ?? {},
        message: target.message ?? target.prefs?.warning,
        picked: order.picked(),
        announcement: order.announcement(),
        selectScope(scope) {
          if (!current(target) || target.busy || scope === target.scope) return

          target.scope = scope
          target.version = ++version
          target.message = undefined
          order.clear()
          changed.Fire()
        },
        toggle(id, checked) {
          if (!editable() || !selected) return

          selected.values.visibility[id] = checked
          changed.Fire()
        },
        pick: (id) => editable() && order.pick(id),
        move: (id, key) => editable() && order.move(id, key),
        drop: (from, to, placement) => editable() && order.drop(from, to, placement),
        reload: () => void reload(target),
        save: () => {
          if (editable() && selected && change) void save(target, selected, change)
        },
        cancel: close,
      })
    },
  })

  return (session: Session) => {
    if (!sameRuneSession(session, routed()) || Dialog.AnyOpen()) return

    const worktree = runeLocalPreferenceScope(session, context.services.Servers)
    const target: View = {
      session,
      worktree,
      scope: worktree ? 'worktree' : 'global',
      busy: false,
      drafts: {},
      version: ++version,
    }

    view = target
    Dialog.Open(dialogID)
    void reload(target)
  }
}
