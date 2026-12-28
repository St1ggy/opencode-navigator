import {
  BUG_REPORT_BASE,
  bugReportBrowserTarget,
  createGitHubBugReportTransport,
  initialBugReport,
  renderRuneReport,
  validBugReport,
} from '../../features/sidebar-settings/rune'

import type { BugReportDraft, BugReportResult } from '../../features/sidebar-settings/rune'

const id = 'navigator-report'
// Rune rejects encoded control bytes (including newlines) in external URLs.
const acceptsExternal = (url: string) => url.length <= 2048 && !/%(?:[01][\da-f]|7f)/iu.test(url)

export function createRuneBugReport(context: WindowContext, ui: UiLibrary, version: string) {
  const { App, Dialog, Process, Server, System } = context.services
  const title = context.CreateEditor()
  const body = context.CreateEditor()
  const changed = context.CreateSignal()
  let generation = 0
  let busy = false
  let ready = false
  let status = ''
  let result: BugReportResult | undefined
  let preview: BugReportDraft | undefined
  const transport = createGitHubBugReportTransport(
    async () => false,
    async ([program, ...args], stdin) => {
      const response = await Process.RunAsync({
        program,
        args,
        stdin,
        cwd: App.PluginDataDir(),
        timeout: 15,
        env: { GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1', GH_PAGER: 'cat' },
      })

      return { code: response.code ?? (response.ok ? 0 : 1), stdout: response.stdout, timedOut: response.timedOut }
    },
  )

  function draft() {
    const value = { title: title.Text(), body: body.Text() }

    if (
      validBugReport(value) &&
      value.title.length <= 256 &&
      value.body.length <= 60_000 &&
      !/[\r\n\0]/.test(value.title)
    )
      return value

    status = 'Enter a single-line title (up to 256 characters) and a report (up to 60,000).'
    changed.Fire()
  }

  async function check(confirmed?: BugReportDraft) {
    if (busy || result || (confirmed && !Dialog.IsOpen(id))) return

    const token = generation
    const current = () => token === generation && Dialog.IsOpen(id)
    let sending = false

    busy = true
    status = 'Checking GitHub CLI…'
    changed.Fire()
    try {
      const state = await transport.probe()

      if (!current()) return

      ready = state.status === 'ready'
      status = state.message

      if (!confirmed || !ready || preview !== confirmed || JSON.stringify(confirmed) !== JSON.stringify(draft())) return

      sending = true
      status = 'Sending report…'
      changed.Fire()
      result = await transport.send(confirmed)
      status = result.message

      if (result.status === 'failed') result = undefined
    } catch {
      if (sending) {
        result = { status: 'uncertain', message: 'Outcome unknown. Check GitHub before sending again.' }
        status = result.message
      } else {
        ready = false
        status = 'Could not check GitHub CLI. You can still open the browser.'
      }
    } finally {
      busy = false
      preview = undefined

      if (current()) changed.Fire()
    }
  }

  function browse(copy = false) {
    if (busy || preview) return

    if (result) {
      const url = result.url ?? BUG_REPORT_BASE

      if (!copy) return System.OpenExternal(url)

      System.CopyText(url)
      status = `${result.message} Link copied.`
      changed.Fire()

      return
    }

    const value = draft()

    if (!value) return

    // A user-copied link can still carry the original multiline draft.
    const target = bugReportBrowserTarget(value, (text) => Server.EncodeUri(text), copy ? undefined : acceptsExternal)

    if (copy) {
      System.CopyText(target.url)
      status = target.needsCopy
        ? 'Form link copied. The draft is too long for the URL. Fill in the missing fields manually.'
        : 'GitHub form link copied. It includes your draft.'
      changed.Fire()

      return
    }

    if (target.needsCopy) {
      System.CopyText(target.copyText)
      status = 'Report copied. Paste it into the GitHub form.'
      changed.Fire()
    }

    System.OpenExternal(target.url)
  }

  context.Disposing.Connect(() => {
    generation++
  })
  context.AddDialog({
    id,
    title: 'Report a bug',
    size: 'large',
    onDismiss: () => {
      generation++
    },
    render() {
      const confirmed = preview

      return renderRuneReport(ui, {
        title,
        body,
        busy,
        ready,
        status,
        locked: Boolean(result),
        preview,
        back() {
          if (busy) return

          if (!preview) return Dialog.Close()

          preview = undefined
          changed.Fire()
        },
        browse: () => browse(),
        copyLink: () => browse(true),
        review() {
          if (busy || !ready || result) return

          preview = draft()
          changed.Fire()
        },
        send: () => {
          if (confirmed && confirmed === preview) void check(confirmed)
        },
        retry: () => void check(),
      })
    },
  })

  return () => {
    if (busy || Dialog.AnyOpen()) return

    const initial = initialBugReport({
      navigatorVersion: version,
      openCodeVersion: App.Version,
      platform: App.Platform,
      runtime: 'OpenCode Rune Desktop',
    })

    title.SetText('')
    body.SetText(initial.body)
    preview = undefined
    result = undefined
    ready = false
    generation++
    Dialog.Open(id)
    void check()
  }
}
