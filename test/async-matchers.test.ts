import { expect, test } from 'bun:test'

test('awaiting settled promise matchers verifies both resolutions and rejections', async () => {
  await expect(Promise.resolve('ready')).resolves.toBe('ready')
  await expect(Promise.reject(new Error('denied'))).rejects.toThrow('denied')
})

test('awaiting a pending promise matcher waits for completion and propagates failures', async () => {
  let completed = false
  const delayed = async () => {
    await Bun.sleep(5)
    completed = true

    return 'ready'
  }

  await expect(delayed()).resolves.toBe('ready')
  expect(completed).toBe(true)
  let rejected = false

  try {
    await expect(delayed()).resolves.toBe('wrong')
  } catch {
    rejected = true
  }
  expect(rejected).toBe(true)
})
