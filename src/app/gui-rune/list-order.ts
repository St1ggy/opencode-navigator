import { reorderItems } from '../../shared/lib/reorder'

export function createRuneListOrder<Id extends string>(input: {
  label: (id: Id) => string
  order: () => Id[]
  update: (order: Id[]) => void
  notify: () => void
  focus: (id: Id) => void
}) {
  let grabbed: { id: Id; index: number } | undefined
  let announcement: string | undefined

  function position(id: Id, index: number, picked = false) {
    const label = input.label(id)
    const verb = picked ? 'Moving' : 'Placed'

    announcement = `${verb} ${label}: position ${index + 1} of ${input.order().length}.`
    input.notify()
  }

  function place(id: Id, index: number) {
    grabbed = undefined
    const order = input.order()
    const target = order[index]

    if (target && target !== id) input.update(reorderItems(order, id, target, (item) => item))

    position(id, index)
    input.focus(id)
  }

  return {
    picked: () => grabbed?.id,
    announcement: () => announcement,
    clear() {
      grabbed = undefined
      announcement = undefined
    },
    pick(id: Id) {
      if (grabbed?.id === id) {
        place(id, grabbed.index)

        return
      }

      const index = input.order().indexOf(id)

      if (index === -1) return

      grabbed = { id, index }
      position(id, index, true)
    },
    move(id: Id, key: string | undefined) {
      if (grabbed?.id !== id) return

      if (key === 'Escape') {
        grabbed = undefined
        announcement = 'Reordering cancelled.'
        input.notify()

        return
      }

      const last = input.order().length - 1
      const destinations: Record<string, number> = {
        ArrowUp: Math.max(0, grabbed.index - 1),
        ArrowDown: Math.min(last, grabbed.index + 1),
        Home: 0,
        End: last,
      }
      const index = key === undefined ? undefined : destinations[key]

      if (index === undefined) return

      grabbed.index = index
      position(id, index, true)
    },
    drop(source: string | undefined, target: Id, placement: UiEvent['placement']) {
      const id = input.order().find((candidate) => candidate === source)

      if (!id || id === target) return

      const order = input.order()
      const from = order.indexOf(id)
      const to = order.indexOf(target)

      if (from === -1 || to === -1) return

      let destination = to

      if (placement === 'after' && from > to) destination++

      if (placement === 'before' && from < to) destination--

      place(id, destination)
    },
  }
}
