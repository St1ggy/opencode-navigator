import { expect, mock, test } from 'bun:test'

import { createRuneResetDialog } from '../../../src/app/gui-rune/reset-dialog'

function fixture() {
  const credit = { id: 'first', type: 'codexRateLimits', status: 'available', title: 'First grant' }
  const snapshot = {
    accountId: 'account',
    ordinaryUsageAllowed: false,
    bankedResets: { availableCount: 1, credits: [credit] },
  }
  const picker = mock(async () => credit)
  const codex = mock(async () => ({ snapshot }))
  const confirm = mock(async () => false)
  const services = { Dialog: { AnyOpen: () => false, ConfirmAsync: confirm }, Toast: { Show: mock() } }
  const show = createRuneResetDialog(services, { codex }, picker)
  const options = {
    snapshot,
    target: { modelID: 'model' },
    verify: mock(async () => true),
    live: () => true,
    refresh: mock(),
  }

  return { credit, picker, codex, confirm, options, open: () => show('summary', options) }
}

test('a card opens only a verified review; cancelling the confirmation never consumes a credit', async () => {
  const { open, picker, credit, codex, confirm, options } = fixture()

  await Promise.all([open(), open()])
  expect(picker).toHaveBeenCalledTimes(1)
  expect(codex).toHaveBeenCalledTimes(1)
  expect(codex.mock.calls[0][0]).toMatchObject({ action: 'review', creditID: credit.id })
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(options.refresh).not.toHaveBeenCalled()
})

test('dismissed, stale, blocked, expired and substituted cards cannot reach the helper', async () => {
  const { open, picker, credit, codex, confirm, options } = fixture()

  picker.mockResolvedValueOnce()
  await open()
  picker.mockResolvedValueOnce({ ...credit, id: 'foreign' })
  await open()
  options.verify.mockResolvedValueOnce(false)
  await open()
  options.blocked = true
  await open()
  expect(picker.mock.calls.at(-1)[2]).toBe(true)
  options.blocked = false
  credit.expiresAt = 1
  await open()
  expect(codex).not.toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
})
