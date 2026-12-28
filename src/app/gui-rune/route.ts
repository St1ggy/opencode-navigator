import { remoteWorktreeKey } from '../native/worktree-key'

export function sameRuneWorkspace(first: Session | undefined, second: Session | undefined) {
  return first?.serverId === second?.serverId && first?.directory === second?.directory
}

export function sameRuneSession(first: Session | undefined, second: Session | undefined) {
  return first?.id === second?.id && sameRuneWorkspace(first, second)
}

// Reject alternate spellings instead of rewriting a host's storage key.
function canonicalIpv6(host: string) {
  const [left, right, extra] = host.slice(1, -1).split('::', 3)
  const start = left ? left.split(':') : []
  const end = right ? right.split(':') : []
  const missing = 8 - start.length - end.length

  if (extra !== undefined || (right === undefined ? missing !== 0 : missing < 2)) return false

  const words = [...start, ...Array.from({ length: missing }, () => '0'), ...end]

  if (words.some((word) => !/^(?:0|[1-9a-f][\da-f]{0,3})$/u.test(word))) return false

  // Only the first longest run of two or more zeros may be compressed.
  let longest = 1
  let index = -1
  let length = 0

  for (const [position, word] of words.entries()) {
    length = word === '0' ? length + 1 : 0

    if (length > longest) {
      longest = length
      index = position - length + 1
    }
  }

  return index < 0 ? right === undefined : index === start.length && longest === missing
}

function addressScope(key: string, servers?: ServersService) {
  // The host normalizes its endpoint and strips userinfo. Never derive a
  // different storage key by trimming, decoding or deleting URL components.
  if (key.length > 280) return false

  const match = /^https?:\/\/([a-z0-9.-]+|\[[\da-f:]+\])(?::([1-9]\d{0,4}))?$/u.exec(key)

  if (!match || Number(match[2]) > 65_535) return false

  const host = match[1]

  if (host.startsWith('[')) {
    if (!canonicalIpv6(host)) return false
  } else if (
    host.split('.').some((label) => !label || label.length > 63 || label.startsWith('-') || label.endsWith('-'))
  )
    return false

  const endpoint = servers?.Endpoint?.(key)

  return endpoint?.key === key && endpoint.url === key && endpoint.sameMachine === false
}

export function runeLocalPreferenceScope(session: Session, servers?: ServersService) {
  const { serverId: serverID, directory, id: sessionID } = session

  if (!directory?.trim() || !sessionID?.trim() || !serverID) return

  if (serverID === 'local') return directory === 'global' || directory.startsWith('[') ? undefined : directory

  // Both Desktop contracts use plugin:id for contributed servers.
  if (!/^[a-zA-Z][\w.-]*:[a-zA-Z_][\w.-]*$/.test(serverID) && !addressScope(serverID, servers)) return

  return remoteWorktreeKey(serverID, directory)
}

export function currentRemoteScope(scope: string, services: Pick<WindowContext['services'], 'Servers' | 'Sessions'>) {
  const session = services.Sessions.Routed()

  return (
    !!session &&
    services.Servers.Current() === session.serverId &&
    scope === runeLocalPreferenceScope(session, services.Servers)
  )
}
