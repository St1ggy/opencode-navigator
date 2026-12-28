import { expect, mock, test } from 'bun:test'

import { transcriptText } from '../../../src/app/gui-rune/transcript'

const session = { id: 'one', directory: '/test path', serverId: 'fixture:remote' }
const visible = {
  id: 'answer',
  type: 'assistant',
  content: [
    { type: 'reasoning', text: 'private' },
    { type: 'text', text: 'hidden', synthetic: true },
    { type: 'text', text: 'Answer' },
    { type: 'tool', text: 'ignored' },
  ],
}
const prompt = { id: 'prompt', type: 'user', text: 'Question' }
const current = () => true

function history(...pages) {
  return { EncodeUri: encodeURIComponent, RequestAsync: mock(async () => ({ ok: true, json: pages.shift() })) }
}

test('export uses only visible text across a paginated staged revert on the selected server', async () => {
  for (const last of [true, false]) {
    const server = history(
      { data: { id: session.id, revert: { messageID: 'cut' } } },
      { data: [{ ...prompt, id: 'newer', text: 'hidden' }], cursor: { next: 'a/b' } },
      { data: [{ ...prompt, id: 'cut' }, visible, prompt] },
    )

    expect(await transcriptText(server, session, current, last)).toBe(
      last ? 'Answer' : 'User:\nQuestion\n\nAssistant:\nAnswer',
    )
    expect(server.RequestAsync.mock.calls[2]).toEqual([
      'GET',
      '/api/session/one/message?limit=100&cursor=a%2Fb',
      undefined,
      { server: session.serverId, directory: session.directory },
    ])
  }
})

test('export refuses stale, foreign, truncated and inconsistent history', async () => {
  for (const server of [
    history({ data: { id: 'two' } }),
    history({ data: { id: 'one', location: { directory: '/other' } } }),
    history({ data: { id: 'one', revert: { messageID: 'missing' } } }, { data: [visible] }),
    history({ data: { id: 'one' } }, { data: [visible, visible] }),
    history(
      { data: { id: 'one' } },
      { data: [prompt], cursor: { next: 'more' } },
      { data: [], cursor: { next: 'more' } },
    ),
  ])
    await expect(transcriptText(server, session, current, false)).rejects.toThrow()

  const stale = history()

  await expect(transcriptText(stale, session, () => false, false)).rejects.toThrow()
  expect(stale.RequestAsync).not.toHaveBeenCalled()
})
