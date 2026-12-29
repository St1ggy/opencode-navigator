import { createRuneArchiveUpdate } from './archive-update'

import type { UpdateClient, UpdateResult } from '../navigator-install/contract'

export function createManagedUpdate(context: WindowContext, running: string, client: UpdateClient) {
  const { Dialog, Toast } = context.services
  const fallback = createRuneArchiveUpdate(context, running)
  const changed = context.CreateSignal()
  let managed: boolean | undefined
  let enabled = false
  let disposed = false
  let busy = false
  let installed = false
  let offer: UpdateResult | undefined
  let description = 'Checking the local installation…'
  let timer: TaskHandle | undefined

  function show(message: string) {
    if (disposed) return

    description = message
    changed.Fire()
  }

  async function apply(target: UpdateResult, unattended: boolean) {
    if (!target.token || !target.version || disposed) return

    if (!unattended) {
      const confirmed = await Dialog.ConfirmAsync({
        title: `Update Navigator to ${target.version}?`,
        body: `Update the local V2 TUI and server npm pins and install the matching Rune archive. Back up global settings and retain ${running}. OpenCode may ask you to trust the new files.`,
        confirmLabel: 'Install update',
      })

      if (!confirmed || disposed) return
    }

    show('Rechecking update…')
    const result = await client({ action: 'install', token: target.token, unattended }, show)

    if (!result.installed || result.version !== target.version) throw new Error('Unconfirmed installation')

    installed = true
    offer = undefined
    show(`Installed ${result.version}. Restart OpenCode and review any trust prompt.`)

    if (!disposed) Toast.Show({ title: description, variant: 'success' })
  }

  async function run(background: boolean, setting?: boolean) {
    if (disposed || busy || installed || (!background && Dialog.AnyOpen())) return

    busy = true
    changed.Fire()
    try {
      if (managed === undefined) {
        const state = await client({ action: 'inspect' })

        managed = state.managed
        enabled = state.enabled
      }

      if (!managed || disposed) return

      if (setting !== undefined) {
        if (
          setting &&
          !(await Dialog.ConfirmAsync({
            title: 'Install future updates automatically?',
            body: 'Check on startup and daily. Install stable Navigator releases for the local V2 TUI, server and Rune without another confirmation. OpenCode still controls trust.',
            confirmLabel: 'Enable automatic updates',
          }))
        )
          return

        if (disposed) return

        const state = await client({ action: 'automatic', enabled: setting })

        enabled = state.enabled

        return
      }

      if (!background && offer?.token) {
        await apply(offer, false)

        return
      }

      show('Checking for updates…')
      const result = await client({ action: 'check' }, show)

      if (disposed) return

      enabled = result.enabled
      offer = result
      show(
        result.token
          ? `Navigator ${result.version} is available. Running ${running}.`
          : `Navigator ${running} is current.`,
      )

      if (background && enabled && result.token) await apply(result, true)
    } catch {
      offer = undefined
      show('Could not verify or update Navigator. Check the local installation and network, then retry.')
    } finally {
      busy = false

      if (!disposed) changed.Fire()
    }
  }

  async function schedule() {
    await run(true)

    if (!disposed && !installed && managed !== false) timer = task.delay(86_400, () => void schedule())
  }
  context.Disposing.Connect(() => {
    disposed = true
    timer?.cancel()
  })
  task.defer(() => void schedule())

  return () => {
    if (managed === false) return fallback()

    const action = offer?.token ? `Update to ${offer.version}` : 'Check for updates'

    return {
      description,
      busy,
      disabled: installed,
      label: installed ? 'Restart required' : action,
      check: () => void run(false),
      browse: fallback().browse,
      automatic: managed && !installed ? { enabled, toggle: (value: boolean) => void run(false, value) } : undefined,
    }
  }
}
