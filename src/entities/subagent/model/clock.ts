import { type Accessor, createEffect, createSignal, onCleanup } from 'solid-js'

export function createSubagentClock(key: Accessor<string | undefined>) {
  const [now, setNow] = createSignal(Date.now())

  createEffect(() => {
    if (key() === undefined) return

    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)

    onCleanup(() => clearInterval(timer))
  })

  return now
}
