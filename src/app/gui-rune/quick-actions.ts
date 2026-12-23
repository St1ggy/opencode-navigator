import { QUICK_ACTIONS } from '../../entities/quick-action/catalog'

import { sameRuneSession } from './route'

import type { RuneQuickAction } from '../../entities/quick-action/rune'

type JumpAction = 'session.first' | 'session.last' | 'session.messages_last_user'

function messageTarget(timeline: TimelineService, session: Session, id: JumpAction) {
  const turns = timeline.Turns(session.id)

  if (id === 'session.first') return turns[0]?.messageId

  if (id === 'session.last') return turns.at(-1)?.messageId

  for (let index = turns.length - 1; index >= 0; index--) {
    if (turns[index].role === 'user') return turns[index].messageId
  }
}

export function createRuneQuickActions(context: WindowContext, routed: () => Session | undefined) {
  const { Layout, Servers, Timeline, Toast } = context.services

  return function quickActions(session: Session): RuneQuickAction[] {
    const ready = () => Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')

    return QUICK_ACTIONS.map(({ command, label }) => {
      const { directory, id, serverId } = session
      const item = { id: command, label: command === 'permission.mode' ? 'Permissions settings' : label }

      if (command === 'session.new') {
        return {
          ...item,
          disabled: ready() ? undefined : 'The selected server is unavailable',
          run: () => {
            if (sameRuneSession(session, routed()) && ready()) Layout.OpenDraft({ directory, serverKey: serverId })
          },
        }
      }

      if (command !== 'session.first' && command !== 'session.last' && command !== 'session.messages_last_user')
        return { ...item, disabled: 'No equivalent action verified for Rune plugins' }

      return {
        ...item,
        disabled: messageTarget(Timeline, session, command) ? undefined : 'Requires a visible transcript',
        run: () => {
          if (!sameRuneSession(session, routed())) return

          const target = messageTarget(Timeline, session, command)

          if (!target || !Timeline.ScrollToMessage(id, target))
            Toast.Show({ title: 'The message is no longer available', variant: 'error' })
        },
      }
    })
  }
}
