import { sameRuneSession } from './route'

type TranscriptAction = 'session.copy' | 'messages.copy' | 'session.export'
type Message = {
  id: string
  type: string
  text?: string
  content?: { type: string; text?: string; synthetic?: boolean }[]
}

function messageText(message: Message) {
  if (message.type === 'user') return message.text

  if (message.type !== 'assistant') return

  return message.content
    ?.flatMap((part) => (part.type === 'text' && !part.synthetic && typeof part.text === 'string' ? [part.text] : []))
    .join('\n\n')
}

export async function transcriptText(server: ServerService, session: Session, current: () => boolean, last: boolean) {
  const path = `/api/session/${server.EncodeUri(session.id)}`
  const read = async (suffix = '') => {
    if (!current()) throw new Error('Session changed')

    const reply = await server.RequestAsync('GET', path + suffix, undefined, {
      server: session.serverId,
      directory: session.directory,
    })

    if (!reply.ok || !current() || (reply.json?.location && reply.json.location.directory !== session.directory))
      throw new Error('History unavailable')

    return reply.json
  }
  const { data: info } = await read()

  if (info?.id !== session.id || (info.location && info.location.directory !== session.directory))
    throw new Error('Unexpected session')

  const boundary = info.revert?.messageID
  let visible = !info.revert
  let query = 'order=desc'
  const seen = new Set<string>()
  const cursors = new Set<string>()
  const lines: string[] = []
  let length = 0

  function collect(messages: Message[]) {
    for (const message of messages) {
      if (!message?.id || seen.has(message.id)) throw new Error('Unstable history')

      seen.add(message.id)

      if (!visible) {
        visible = message.id === boundary
        continue
      }

      const text = messageText(message)

      if (typeof text !== 'string' || !text.trim()) continue

      length += text.length + 16

      if (length > 1_000_000) throw new Error('Transcript too large')

      if (last) {
        if (message.type === 'assistant') return text
      } else lines.push(`${message.type === 'user' ? 'User' : 'Assistant'}:\n${text}`)
    }
  }

  for (let page = 0; page < 50; page++) {
    const response = await read(`/message?limit=100&${query}`)

    if (!Array.isArray(response.data)) throw new Error('Invalid history')

    const answer = collect(response.data)

    if (answer) return answer

    const next = response.cursor?.next

    if (next == null || next === '') {
      if (visible && lines.length > 0) return lines.toReversed().join('\n\n')

      break
    }

    if (typeof next !== 'string' || cursors.has(next)) break

    cursors.add(next)
    query = `cursor=${server.EncodeUri(next)}`
  }

  throw new Error('No complete transcript')
}

export function createRuneTranscript(context: WindowContext, routed: () => Session | undefined) {
  const { App, Dialog, Server, Servers, Sessions, System, Toast } = context.services
  let generation = 0
  let busy = false
  const invalidate = () => {
    generation++
  }

  context.Disposing.Connect(invalidate)
  Server.Connected.Connect(invalidate)
  Sessions.RoutedChanged.Connect(invalidate)
  Server.OnEvent('session.revert.', { server: '*' }).Connect((event) => {
    const active = routed()

    if (active && active.serverId === event.serverId && active.id === event.data?.sessionID) invalidate()
  })

  return async (session: Session, action: TranscriptAction) => {
    const revision = generation
    const version = session.messagesVersion
    const current = () =>
      generation === revision &&
      sameRuneSession(session, routed()) &&
      routed()?.messagesVersion === version &&
      Servers.List().some((item) => item.key === session.serverId && item.state === 'ready')

    if (busy || !current()) return

    busy = true
    try {
      // Rune keeps AnyOpen true during Search Everything's closing transition.
      for (let frame = 0; frame < 12 && current() && Dialog.AnyOpen(); frame++) await task.wait(0.05)

      if (!current() || Dialog.AnyOpen()) return

      const file = action === 'session.export'
      const last = action === 'messages.copy'
      const copyTitle = last ? 'Copy last response' : 'Copy transcript'
      const confirmed = await Dialog.ConfirmAsync({
        title: file ? 'Export session text' : copyTitle,
        body: `${session.title}\n\n${last ? 'Last assistant text' : 'User and assistant text only'}. Excludes tools, attachments and reasoning. Messages may contain sensitive information.\n\n${file ? 'Save a plain text file in Navigator’s temporary directory. Move it to keep it. For native export options use the OpenCode session menu.' : 'Replace the system clipboard with this text.'}`,
        confirmLabel: file ? 'Save temporary file' : 'Copy text',
      })

      if (!confirmed || !current()) return

      const text = await transcriptText(Server, session, current, last)

      if (!current()) return

      if (!file) {
        System.CopyText(text)
        Toast.Show({ title: 'Session text copied' })

        return
      }

      const name = `navigator-${System.RandomId()}.txt`
      const saved = await App.WriteDataFileAsync(name, text, { temp: true })

      if (!saved.ok) throw new Error('Save failed')

      if (!current() || Dialog.AnyOpen()) return

      const path = `${App.TempDir()}/${name}`
      const reveal = await Dialog.ConfirmAsync({
        title: 'Session text saved',
        body: path,
        confirmLabel: 'Show in folder',
      })

      if (reveal && current()) System.Reveal(path)
    } catch {
      if (current())
        Toast.Show({ title: 'Could not export session text. Try the OpenCode session menu.', variant: 'error' })
    } finally {
      busy = false
    }
  }
}
