import { parseLimitsRefreshMinutes } from '../../shared/config'

export function createRuneLimitsSchedule(delay = (seconds: number, run: () => void) => task.delay(seconds, run)) {
  let pending: { handle: TaskHandle; minutes: number } | undefined

  function cancel() {
    pending?.handle.cancel()
    pending = undefined
  }

  return {
    cancel,
    schedule(interval: number | undefined, read: () => void) {
      const minutes = parseLimitsRefreshMinutes(interval)

      if (pending?.minutes === minutes) return

      cancel()

      if (!minutes) return

      const handle = delay(minutes * 60, () => {
        if (pending?.handle !== handle) return

        pending = undefined

        read()
      })

      pending = { handle, minutes }
    },
  }
}
