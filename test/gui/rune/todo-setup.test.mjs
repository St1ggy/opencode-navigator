import { expect, mock, test } from 'bun:test'

import { createRuneConfigReview } from '../../../src/app/gui-rune/config-review'

const session = { id: 'one', directory: '/test path', serverId: 'fixture:remote' }
const source = { type: 'document', path: '/test path/opencode.jsonc', info: { experimental: { todo: false } } }

function fixture(confirm, initial) {
  const copy = mock()
  const server = { key: session.serverId, state: 'ready', name: 'Selected server' }
  const signal = { Connect: mock() }
  let response = initial ?? { data: [{ ...source, path: '/global.json', info: { secret: 'private' } }, source] }
  const request = mock(async () => ({ ok: true, json: response }))
  const dialog = {
    AnyOpen: () => false,
    SelectAsync: mock(async () => '0'),
    ConfirmAsync: mock(
      async () =>
        confirm?.((value) => {
          response = value
        }) ?? true,
    ),
  }
  const context = {
    Disposing: signal,
    services: {
      Dialog: dialog,
      Sessions: { RoutedChanged: signal },
      Servers: { List: () => [server] },
      Server: { Connected: signal, RequestAsync: request, EncodeUri: encodeURIComponent },
      Toast: { Show: mock() },
      System: { CopyText: copy },
    },
  }
  const open = createRuneConfigReview(context, () => session, mock())

  return { copy, dialog, request, run: (routing) => open(session, routing) }
}

test('routing previews isolate one server and discard changed or ambiguous sources', async () => {
  const name = 'server.with.dots'
  const definition = { type: 'remote', headers: { authorization: 'private' }, codemode: false }
  const entry = { ...source, info: { mcp: { servers: { [name]: definition } } } }
  const target = { name, mode: 'direct' }
  const review = fixture(undefined, { data: [entry] })

  await review.run(target)
  expect(review.dialog.ConfirmAsync.mock.calls[0][0].body).toContain('Direct → Code Mode')
  expect(review.dialog.ConfirmAsync.mock.calls[0][0].body).not.toContain('private')
  expect(review.copy).toHaveBeenCalledWith('"codemode": true')
  for (const data of [[entry, entry], [{ ...entry, path: '/changed.json' }], [], [source]]) {
    const stale = fixture((set) => set({ data }), { data: [entry] })

    await stale.run(target)
    expect(stale.copy).not.toHaveBeenCalled()
  }
})

test('Todo setup previews only the effective source and copies a single field after revalidation', async () => {
  const { run, copy, request, dialog } = fixture()

  await run()
  expect(request).toHaveBeenCalledTimes(2)
  for (const call of request.mock.calls)
    expect(call).toEqual([
      'GET',
      '/api/config?location%5Bdirectory%5D=%2Ftest%20path',
      undefined,
      { server: session.serverId },
    ])
  expect(dialog.SelectAsync.mock.calls[0][0].options).toEqual([{ label: source.path, value: '0' }])
  expect(dialog.ConfirmAsync.mock.calls[0][0].body).not.toContain('private')
  expect(copy).toHaveBeenCalledWith('"todo": true')
})

test('Todo setup rejects cancelled, shadowed and foreign-location previews', async () => {
  for (const confirm of [
    () => false,
    (set) => set({ data: [source, { ...source, path: '/other.json' }] }),
    (set) => set({ location: { directory: '/elsewhere' }, data: [source] }),
  ]) {
    const { run, copy } = fixture(confirm)

    await run()
    expect(copy).not.toHaveBeenCalled()
  }
})
