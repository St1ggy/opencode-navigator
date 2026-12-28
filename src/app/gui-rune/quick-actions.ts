import { QUICK_ACTIONS, orderQuickActionIds } from '../../entities/quick-action/catalog'

import { sameRuneSession } from './route'

import type { RuneQuickAction } from '../../entities/quick-action/rune'
import type { QuickActionId } from '../../shared/config'
import type { RunePresetSnapshot } from '../rune-preferences-helper/contract'
import type { createRuneTranscript } from './transcript'

type JumpAction = 'session.first' | 'session.last' | 'session.messages_last_user'

const nativeCommands: Partial<Record<QuickActionId, string>> = {
  'session.list': 'sessions',
  'session.fork': 'session.fork',
  'session.compact': 'session.compact',
  'session.message.previous': 'message.previous',
  'session.message.next': 'message.next',
}

function runNativeCommand(commands: CommandsService, toast: ToastService, command: string) {
  try {
    if (commands.Run(command)) return
  } catch {
    // Older Rune hosts reject built-in commands from installed plugins.
  }

  toast.Show({ title: 'This action is unavailable in OpenCode', variant: 'error' })
}

function messageTarget(timeline: TimelineService, session: Session, id: JumpAction) {
  const turns = timeline.Turns(session.id)

  if (id === 'session.first') return turns[0]?.messageId

  if (id === 'session.last') return turns.at(-1)?.messageId

  for (let index = turns.length - 1; index >= 0; index--) {
    if (turns[index].role === 'user') return turns[index].messageId
  }
}

export function runeQuickActionLabel(id: QuickActionId) {
  if (id === 'session.export') return 'Export session text'

  return id === 'permission.mode'
    ? 'Permissions settings'
    : (QUICK_ACTIONS.find(({ command }) => command === id)?.label ?? id)
}

export function createRuneQuickActions(
  context: WindowContext,
  routed: () => Session | undefined,
  preferences?: () => RunePresetSnapshot | undefined,
  transcript?: ReturnType<typeof createRuneTranscript>,
) {
  const { Commands, Layout, Server, Servers, Timeline, Toast } = context.services

  return function quickActions(session: Session): RuneQuickAction[] {
    const ready = () => Servers.List().some((server) => server.key === session.serverId && server.state === 'ready')
    const current = () => sameRuneSession(session, routed())
    const hasUserMessage = () => Timeline.Turns(session.id).some((turn) => turn.role === 'user')

    const snapshot = preferences?.()
    const order = orderQuickActionIds(
      snapshot?.worktree?.actionOrder ?? snapshot?.global.actionOrder ?? QUICK_ACTIONS.map(({ command }) => command),
      new Set(snapshot?.catalog.actions),
    )

    return order.map((command) => {
      const { directory, id, serverId } = session
      const item = { id: command, label: runeQuickActionLabel(command) }

      if (command === 'permission.mode') {
        return {
          ...item,
          run: () => {
            if (current()) Layout.OpenSettings('general')
          },
        }
      }

      if (command === 'session.new') {
        return {
          ...item,
          disabled: ready() ? undefined : 'The selected server is unavailable',
          run: () => {
            if (current() && ready()) Layout.OpenDraft({ directory, serverKey: serverId })
          },
        }
      }

      const native = nativeCommands[command]

      if (native) {
        const requiresMessages = command === 'session.compact' || command === 'session.fork'
        const unavailable = () => {
          if (!ready()) return 'The selected server is unavailable'

          if (command === 'session.compact' && routed()?.parentId) return 'Requires a root session'

          if (requiresMessages && !Server.CanWrite()) return 'The selected server is read-only'

          if (requiresMessages && !hasUserMessage()) return 'Requires conversation messages'
        }

        return {
          ...item,
          disabled: unavailable(),
          run: () => {
            if (current() && !unavailable()) runNativeCommand(Commands, Toast, native)
          },
        }
      }

      if (transcript && (command === 'session.export' || command === 'session.copy' || command === 'messages.copy'))
        return {
          ...item,
          disabled: ready() ? undefined : 'The selected server is unavailable',
          run: () => {
            if (current() && ready()) void transcript(session, command)
          },
        }

      if (command === 'session.export')
        return { ...item, disabled: 'Use Export in the OpenCode session menu. Rune plugins cannot start it.' }

      if (command !== 'session.first' && command !== 'session.last' && command !== 'session.messages_last_user')
        return { ...item, disabled: 'No equivalent action verified for Rune plugins' }

      return {
        ...item,
        disabled: messageTarget(Timeline, session, command) ? undefined : 'Requires a visible transcript',
        run: () => {
          if (!current()) return

          const target = messageTarget(Timeline, session, command)

          if (!target || !Timeline.ScrollToMessage(id, target))
            Toast.Show({ title: 'The message is no longer available', variant: 'error' })
        },
      }
    })
  }
}
