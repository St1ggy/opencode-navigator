import { expect, mock, test } from 'bun:test'

import { createRuneArchiveUpdate, runeArchiveRelease } from '../../../src/app/gui-rune/archive-update'

const release = {
  tagName: 'v3.4.5',
  url: 'https://github.com/St1ggy/opencode-navigator/releases/tag/v3.4.5',
  isDraft: false,
  isPrerelease: false,
  assets: [{ name: 'opencode-navigator-rune-3.4.5.tgz', state: 'uploaded', size: 345 }],
}

test('only an exact published Rune asset can establish archive currency', () => {
  expect(runeArchiveRelease(release, '3.4.5').newer).toBe(false)
  expect(runeArchiveRelease(release, '3.4.4').newer).toBe(true)
  for (const change of [
    { isDraft: true },
    { isPrerelease: true },
    { tagName: 'v3.4.5-rc.1' },
    { url: 'https://example.com' },
    { assets: [] },
    { assets: [...release.assets, ...release.assets] },
    { assets: [{ ...release.assets[0], size: 0 }] },
    { assets: [{ ...release.assets[0], name: 'opencode-navigator-3.4.5.tgz' }] },
  ])
    expect(runeArchiveRelease({ ...release, ...change }, '3.4.5')).toBeUndefined()
})

test('archive checks serialize requests, invalidate stale offers and open only after a recheck and confirmation', async () => {
  let value = release
  const run = mock(async () => ({ ok: true, stdout: JSON.stringify(value) }))
  const open = mock()
  const confirm = mock(async () => true)
  const view = createRuneArchiveUpdate(
    {
      CreateSignal: () => ({ Fire: mock() }),
      Disposing: { Connect: mock() },
      services: {
        App: { PluginDataDir: () => '/test' },
        Dialog: { AnyOpen: () => false, ConfirmAsync: confirm },
        Process: { RunAsync: run },
        System: { OpenExternal: open },
      },
    },
    '3.4.4',
  )

  view().check()
  view().check()
  expect(view().busy).toBe(true)
  await Promise.resolve()
  expect(run).toHaveBeenCalledTimes(1)
  expect(view().label).toBe('Review 3.4.5')
  value = { ...release, assets: [] }
  view().check()
  await Promise.resolve()
  expect(confirm).not.toHaveBeenCalled()
  expect(view().description).toContain('Could not verify')
  value = release
  view().check()
  await Promise.resolve()
  view().check()
  await Promise.resolve()
  await Promise.resolve()
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(open).toHaveBeenCalledWith(release.url)
})
