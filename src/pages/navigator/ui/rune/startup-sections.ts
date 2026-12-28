import type { RuneSectionLayout, RuneSidebarSection } from './section'

// Only retain the first mount's pending sections. A disclosure, a move to a
// different surface or a new route must never put an active view back to sleep.
export function createRuneStartupSections() {
  let pending: Set<RuneSidebarSection> | undefined

  function finish() {
    pending = new Set()
  }

  function dismiss(id: RuneSidebarSection, nested: boolean) {
    pending?.delete(id)

    if (nested && id === 'mcp') pending?.delete('code_mode')
  }

  function view(layout: RuneSectionLayout, nested: boolean, settled = true) {
    const visible = (id: RuneSidebarSection) =>
      layout.sections[id] &&
      layout.expanded[id] &&
      (id !== 'code_mode' || !nested || (layout.sections.mcp && layout.expanded.mcp))

    // Default disclosure is provisional while the private Worktree is loading.
    pending ??= new Set(layout.order.filter((id): id is RuneSidebarSection => id !== 'lsp'))

    if (settled) {
      for (const id of pending) if (!visible(id)) pending.delete(id)
    }

    return (id: RuneSidebarSection, loading: boolean) => {
      if (!visible(id)) return false

      if (!loading) pending?.delete(id)

      return pending?.has(id) === true
    }
  }

  return { view, finish, dismiss }
}
