import { expect, test } from 'bun:test'

import { createRuneBugReport } from '../../../src/app/gui-rune/bug-report'

const settle = () => new Promise((resolve) => setImmediate(resolve))

async function fixture(authenticated = true) {
  const sent = []
  const opened = []
  const copied = []
  const controls = new Map()
  let dialog
  let active = false
  const control = (item) => controls.set(item.key, item)
  const ui = { field: control, button: control, col: Boolean, row: Boolean, text: String, frame: Boolean }
  const context = {
    AddDialog(value) {
      dialog = value
    },
    CreateEditor() {
      let value = ''

      return {
        SetText: (text) => {
          value = text
        },
        Text: () => value,
      }
    },
    CreateSignal: () => ({ Fire: () => dialog.render() }),
    Disposing: { Connect: Boolean },
    services: {
      App: { Version: 'test', Platform: 'linux', PluginDataDir: () => '/synthetic' },
      Server: { EncodeUri: encodeURIComponent },
      System: {
        OpenExternal(url) {
          opened.push(url)
        },
        CopyText(text) {
          copied.push(text)
        },
      },
      Dialog: {
        AnyOpen: () => active,
        IsOpen: () => active,
        Open: () => {
          active = true
        },
      },
      Process: {
        async RunAsync({ args, stdin }) {
          if (args[0] === 'auth' && !authenticated) return { code: 1, stdout: '' }

          if (args.includes('--body-file')) {
            sent.push({ args, stdin })

            return { code: 1, timedOut: true, stdout: '' }
          }

          return { code: 0, stdout: '--type' }
        },
      },
    },
  }
  const open = createRuneBugReport(context, ui, 'test')

  open()
  await settle()
  const title = controls.get('report-title').editor
  const body = controls.get('report-body').editor

  title.SetText('Example & details')
  body.SetText('Only the edited report')

  return { sent, opened, copied, title, body, press: (key) => controls.get(`report-${key}`).onPress() }
}

test('Rune external links respect the host limit and preserve multiline reports on the clipboard', async () => {
  const host = await fixture(false)

  for (const body of ['First\nSecond', 'A\tB', 'x'.repeat(2048), 'é'.repeat(400)]) {
    host.body.SetText(body)
    host.press('browser')
    const url = new URL(host.opened.at(-1))

    expect(url.searchParams.get('title')).toBe(host.title.Text())
    expect(url.searchParams.has('report')).toBe(false)
    expect(host.copied.at(-1)).toBe(body)
    host.press('link')
    expect(new URL(host.copied.at(-1)).searchParams.get('report')).toBe(body)
  }
  host.title.SetText('Title\twith tab')
  host.press('browser')
  expect(host.opened.at(-1)).toBe('https://github.com/St1ggy/opencode-navigator/issues/new?template=bug_report.yml')
  expect(host.copied.at(-1)).toBe(`${host.title.Text()}\n\n${host.body.Text()}`)
  expect(host.sent).toHaveLength(0)
})

test('Rune reports reject stale drafts and duplicate confirmation, including after an uncertain send', async () => {
  const host = await fixture()

  host.press('review')
  host.body.SetText('Changed')
  host.press('send')
  await settle()
  expect(host.sent).toHaveLength(0)
  host.press('review')
  host.press('send')
  host.press('send')
  await settle()
  host.press('send')
  host.press('browser')
  expect(host.sent).toHaveLength(1)
  expect(host.sent[0].args).toContain('Bug')
  expect(host.sent[0].stdin).toBe('Changed')
  expect(host.opened).toEqual(['https://github.com/St1ggy/opencode-navigator/issues'])
  host.press('link')
  expect(host.copied).toEqual(host.opened)
})

test('Rune browser reports work without gh authentication and copy oversized bodies', async () => {
  const host = await fixture(false)

  host.press('browser')
  const target = new URL(host.opened[0])

  expect(target.searchParams.get('title')).toBe('Example & details')
  expect(target.searchParams.get('report')).toBe('Only the edited report')
  host.body.SetText('x'.repeat(8000))
  host.press('browser')
  expect(host.copied).toEqual([host.body.Text()])
  expect(new URL(host.opened[1]).searchParams.has('report')).toBe(false)
  host.press('link')
  expect(host.copied[1]).toBe(host.opened[1])
  expect(host.sent).toHaveLength(0)
})
