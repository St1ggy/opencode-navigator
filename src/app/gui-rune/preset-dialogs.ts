import { serializePortableSettings } from '../../entities/preferences/presets'
import { renderRunePresets } from '../../features/sidebar-settings/rune'
import { layoutPresetPreview } from '../../shared/lib/preset-preview'

import { runeMcpPersistence } from './mcp-preferences'
import { runeMcpPreview } from './mcp-preset'
import { runePresetDefaults } from './preset-defaults'
import { chooseRunePresetEdit, runePresetChange } from './preset-management'
import { previewRuneProjectProfile, saveRuneProjectProfile } from './project-profile'
import { runeLocalPreferenceScope, sameRuneSession } from './route'

import type { RunePresetKind } from '../../features/sidebar-settings/rune'
import type { RunePresetSnapshot } from '../rune-preferences-helper/contract'
import type { createRuneMcp } from './mcp'
import type { createRunePreferences } from './preferences'
import type { createRunePresetLayout } from './preset-layout'

type View = {
  kind: RunePresetKind
  session: Session
  scope: 'global' | 'worktree'
  localScope?: string
  name?: string
  snapshot?: RunePresetSnapshot
  local?: RunePresetSnapshot
  configurationWarning?: string
  replaceProject?: boolean
  project?: Awaited<ReturnType<typeof previewRuneProjectProfile>> & { source: string; replace: boolean }
  busy: boolean
  message?: string
}

const dialogID = 'presets'

export function createRunePresetDialogs(
  context: WindowContext,
  ui: UiLibrary,
  routed: () => Session | undefined,
  preferences: ReturnType<typeof createRunePreferences>,
  layout: ReturnType<typeof createRunePresetLayout>,
  mcp: ReturnType<typeof createRuneMcp>,
) {
  const { Dialog, Layout, Server, Sessions } = context.services
  const changed = context.CreateSignal()
  let view: View | undefined
  let localPreferenceScope: View['scope'] = 'worktree'
  const current = (target: View) => view === target && sameRuneSession(target.session, routed())
  const close = () => {
    view = undefined

    if (Dialog.IsOpen(dialogID)) Dialog.Close()
  }

  Sessions.RoutedChanged.Connect(() => {
    if (view && !current(view)) close()
  })
  Server.Connected.Connect(close)
  context.Disposing.Connect(close)

  async function run(target: View, action: () => Promise<void>) {
    if (!current(target) || target.busy) return

    target.busy = true
    target.message = undefined
    changed.Fire()
    try {
      await action()
    } catch (error) {
      if (current(target)) target.message = error instanceof Error ? error.message : 'Preset operation failed.'
    } finally {
      target.busy = false

      if (current(target)) changed.Fire()
    }
  }

  function selections(target: View, snapshot = target.snapshot) {
    if (!snapshot || !target.name) return

    const name = target.name
    const linked = target.kind === 'layout' && Object.hasOwn(snapshot.links, name) ? snapshot.links[name] : undefined
    const layoutPreset =
      target.kind === 'layout' && Object.hasOwn(snapshot.layouts, name) ? snapshot.layouts[name] : undefined
    const mcpName = target.kind === 'mcp' ? name : linked
    const states = mcpName && Object.hasOwn(snapshot.mcp, mcpName) ? snapshot.mcp[mcpName] : undefined

    return { layoutPreset, states, mcpName }
  }

  function persistMcp(target: View) {
    if (!target.localScope || !target.local || !target.snapshot) return false

    if (target.session.serverId !== 'local' && target.scope !== 'worktree') return false

    return runeMcpPersistence(
      { saved: target.local, snapshot: target.snapshot, warning: target.configurationWarning },
      target.scope === 'worktree',
      target.session.serverId !== 'local',
    )
  }

  async function read(target: View) {
    const snapshot = await preferences.read(target.localScope)

    if (!current(target)) throw new Error('Session or server changed. Reopen the preset dialog.')

    const resolved = await runePresetDefaults(context, target.session, snapshot)

    if (!current(target)) throw new Error('Session or server changed. Reopen the preset dialog.')

    target.snapshot = resolved.snapshot
    target.local = snapshot
    target.configurationWarning = resolved.warning

    return resolved
  }

  async function refreshSnapshot(target: View) {
    const { snapshot } = await read(target)

    layout.setDefaults(target.session, snapshot)
  }

  function refresh(target: View, refreshMcp: boolean) {
    return run(target, async () => {
      await refreshSnapshot(target)

      if (refreshMcp) mcp.panel(target.session).refresh()
    })
  }

  function manage(target: View, name?: string) {
    return run(target, async () => {
      const before = target.snapshot

      if (!before) return

      const edit = await chooseRunePresetEdit(Dialog, target.kind, before, name)

      if (!edit || !current(target)) return

      const { snapshot: fresh, saved } = await read(target)

      if (name) {
        const previous = target.kind === 'layout' ? before.layouts : before.mcp
        const next = target.kind === 'layout' ? fresh.layouts : fresh.mcp

        if (JSON.stringify(previous[name]) !== JSON.stringify(next[name]))
          throw new Error('The saved preset changed. Review it again before editing.')

        if (edit.operation === 'link' && before.links[name] !== fresh.links[name])
          throw new Error('The linked preset changed. Review it again before editing.')

        const local = target.kind === 'layout' ? target.local?.layouts : target.local?.mcp

        if (edit.operation !== 'link' && (!local || !Object.hasOwn(local, name)))
          throw new Error('This preset is defined in Navigator configuration. Edit it at its source.')
      }

      const captureLayout = () => layout.current(target.scope === 'worktree')
      const change = runePresetChange(target.kind, fresh, edit, captureLayout, () => {
        const panel = mcp.panel(target.session)

        if (!panel.writable || panel.catalog?.status !== 'ready' || !panel.rows || panel.mutating)
          throw new Error('Refresh MCP and wait for pending changes before saving a preset.')

        return Object.fromEntries(
          panel.rows.map((row) => [row.name, row.status === 'connected' ? 'enabled' : 'disabled']),
        )
      })

      await preferences.change(change, saved)

      if (current(target)) await refreshSnapshot(target)
    })
  }

  function projectSource(target: View) {
    const content = selections(target)

    if (!content?.layoutPreset || (content.mcpName && !content.states)) return

    return serializePortableSettings(content.layoutPreset, content.states ?? {})
  }

  function projectWritable(target: View) {
    return current(target) && Server.IsLive() && Server.CanWrite()
  }

  function previewProject(target: View) {
    return run(target, async () => {
      const source = projectSource(target)

      if (!source || !projectWritable(target)) return

      const replace = target.replaceProject === true
      const name = await Dialog.PromptAsync({
        title: replace ? 'Save or replace a project profile' : 'Save a new project profile',
        initial: target.name,
        placeholder: 'Profile name',
        confirmLabel: 'Preview',
      })

      if (name === null || !projectWritable(target)) return

      const preview = await previewRuneProjectProfile(Server, target.session, name, source, replace)

      if (projectWritable(target)) target.project = { ...preview, source, replace }
    })
  }

  function saveProject(target: View) {
    return run(target, async () => {
      const project = target.project

      if (!project || !projectWritable(target)) return

      await read(target)

      if (project.source !== projectSource(target) || !projectWritable(target))
        throw new Error('The preset or selected server changed. Review the project file again.')

      await saveRuneProjectProfile(Server, target.session, project.token)

      if (!current(target)) return

      target.project = undefined
      await refreshSnapshot(target)
      target.message = `Project profile saved to ${project.file}.`
    })
  }

  context.AddDialog({
    id: dialogID,
    title: 'Navigator presets',
    size: 'large',
    onDismiss: () => {
      view = undefined
    },
    render: () => {
      const target = view

      if (!target || !current(target)) return null

      const panel = mcp.panel(target.session)
      const content = selections(target)
      const preview = content?.states && runeMcpPreview(panel, panel.rows ?? [], content.states)
      const worktree = target.scope === 'worktree'
      const layoutReview = content?.layoutPreset && layoutPresetPreview(layout.current(worktree), content.layoutPreset)
      const persist = persistMcp(target)
      let blocked: string | undefined

      if (content) {
        if ((target.kind === 'layout' && !content.layoutPreset) || (content.mcpName && !content.states))
          blocked = 'The preset or linked MCP preset is unavailable.'
        else if (content.states && (!panel.writable || panel.catalog?.status !== 'ready' || panel.mutating))
          blocked = 'Refresh MCP before applying the preset.'
      }

      return renderRunePresets(ui, {
        kind: target.kind,
        scope: target.scope,
        worktree: Boolean(target.localScope),
        busy: target.busy,
        message: target.message ?? target.configurationWarning,
        project: target.project,
        projectOptions:
          content?.layoutPreset && !target.configurationWarning && projectWritable(target)
            ? {
                replace: target.replaceProject === true,
                setReplace(checked) {
                  if (!current(target) || target.busy || target.project) return

                  target.replaceProject = checked
                  changed.Fire()
                },
                preview: () => void previewProject(target),
              }
            : undefined,
        saveProject: () => void saveProject(target),
        names:
          target.snapshot &&
          Object.keys(target.kind === 'layout' ? target.snapshot.layouts : target.snapshot.mcp).sort(),
        review:
          target.name && content
            ? {
                name: target.name,
                layout: layoutReview,
                mcp: preview,
                blocked,
                persist,
              }
            : undefined,
        select(name) {
          target.name = name
          changed.Fire()
          task.defer(() => Layout.Focus('preset-close'))
        },
        manage: (name) => void manage(target, name),
        selectScope(scope) {
          if (scope !== 'global' && (scope !== 'worktree' || !target.localScope)) return

          target.scope = scope

          if (target.localScope) localPreferenceScope = scope

          changed.Fire()
        },
        refresh: () => void refresh(target, true),
        back() {
          if (target.busy) return

          if (target.project) {
            target.project = undefined
            target.message = undefined
            changed.Fire()

            return
          }

          const previous = target.name

          target.name = undefined
          target.replaceProject = undefined
          target.message = undefined
          changed.Fire()

          if (previous)
            task.defer(() => {
              if (current(target) && !target.name) Layout.Focus(`preview-preset-${previous}`)
            })
        },
        close,
        apply: () =>
          void run(target, async () => {
            if (!content || blocked) return

            const { snapshot: fresh, saved } = await read(target)

            if (persist !== persistMcp(target) || JSON.stringify(selections(target, fresh)) !== JSON.stringify(content))
              throw new Error('The saved preset changed. Review it again before applying.')

            if (layoutReview && content.layoutPreset) {
              layout.setDefaults(target.session, fresh)
              const next = layoutPresetPreview(layout.current(worktree), content.layoutPreset)

              if (JSON.stringify(next.rows) !== JSON.stringify(layoutReview.rows))
                throw new Error('The workspace layout changed. Review it again before applying.')
            }

            let failures: string[] = []

            if (content.states && preview) {
              const states = content.states
              const scope = target.scope === 'worktree' ? target.localScope : 'global'

              failures = await mcp
                .panel(target.session)
                .applyPreset(
                  states,
                  preview.changes,
                  persist && scope
                    ? () => preferences.change({ kind: 'connection-states', scope, states }, saved)
                    : undefined,
                )
            }

            if (!current(target)) return

            if (content.layoutPreset) layout.apply(target.session, content.layoutPreset, worktree)

            if (failures.length > 0) {
              const prefix = content.layoutPreset ? 'Layout applied. Could not change MCP: ' : 'Could not change MCP: '

              throw new Error(`${prefix}${failures.join(', ')}. Refresh and retry.`)
            }

            close()
          }),
      })
    },
  })

  return function open(kind: RunePresetKind, session: Session) {
    if (Dialog.AnyOpen() || !sameRuneSession(session, routed())) return

    const localScope = runeLocalPreferenceScope(session, context.services.Servers)
    const target: View = { kind, session, scope: localScope ? localPreferenceScope : 'global', localScope, busy: false }

    view = target
    Dialog.Open(dialogID)
    void refresh(target, false)
  }
}
