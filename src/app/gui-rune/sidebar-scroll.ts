// Panel and overlay mount different native scroll roots. Seed the new range
// with the last observed offset, then release it once Rune reports the position.
export function createSidebarScroll(redraw: () => void, delay = (run: () => void) => task.delay(0.15, run)) {
  let surface: boolean | undefined
  let offset = 0
  let restore = 0
  let generation = 0
  let pending: TaskHandle | undefined

  function reset() {
    generation++
    pending?.cancel()
    pending = undefined
    surface = undefined
    offset = 0
    restore = 0
  }

  function view(floating: boolean) {
    const changed = surface !== floating

    if (changed) {
      generation++
      pending?.cancel()
      surface = floating
      restore = offset
    }

    const token = generation
    const target = restore

    function release() {
      if (token !== generation || !restore) return

      pending = undefined
      restore = 0
      redraw()
    }

    // A clipped range or a hidden root may produce no scroll notification.
    if (changed && target > 0) pending = delay(release)

    return {
      restore: target,
      record(y: number) {
        if (token !== generation || !Number.isFinite(y)) return

        if (target > 0) {
          if (restore && Math.abs(y - target) < 1) {
            pending?.cancel()
            release()
          }

          return
        }

        offset = Math.max(0, y)
      },
    }
  }

  return { view, reset }
}
