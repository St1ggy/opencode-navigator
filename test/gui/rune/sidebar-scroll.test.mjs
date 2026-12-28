import { expect, mock, test } from 'bun:test'

import { createSidebarScroll } from '../../../src/app/gui-rune/sidebar-scroll'

function fixture() {
  const redraw = mock()
  const timers = []
  const scroll = createSidebarScroll(redraw, (run) => {
    const timer = { run, cancel: mock() }

    timers.push(timer)

    return timer
  })

  return { scroll, timers, redraw }
}

test('only transfers measured offsets on surface changes and releases the temporary range', () => {
  const { scroll, timers, redraw } = fixture()
  const dock = scroll.view(false)

  dock.record(109)
  expect(scroll.view(false).restore).toBe(0)
  const overlay = scroll.view(true)

  expect(overlay.restore).toBe(109)
  overlay.record(0)
  expect(redraw).not.toHaveBeenCalled()
  overlay.record(109)
  expect(timers[0].cancel).toHaveBeenCalled()
  expect(redraw).toHaveBeenCalledTimes(1)
  const live = scroll.view(true)

  expect(live.restore).toBe(0)
  live.record(266)
  dock.record(0)
  overlay.record(0)
  expect(scroll.view(false).restore).toBe(266)
  timers[1].run()
  expect(scroll.view(false).restore).toBe(0)
})

test('stale callbacks cannot restore a previous session or interrupt a second transfer', () => {
  const { scroll, timers, redraw } = fixture()

  scroll.view(false).record(100)
  const old = scroll.view(true)

  scroll.view(false)
  timers[0].run()
  expect(scroll.view(false).restore).toBe(100)
  scroll.reset()
  old.record(100)
  timers[1].run()
  expect(redraw).not.toHaveBeenCalled()
  expect(scroll.view(true).restore).toBe(0)
  scroll.view(true).record(NaN)
  expect(scroll.view(false).restore).toBe(0)
})
