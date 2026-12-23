export function sameRuneWorkspace(first: Session | undefined, second: Session | undefined) {
  return first?.serverId === second?.serverId && first?.directory === second?.directory
}

export function sameRuneSession(first: Session | undefined, second: Session | undefined) {
  return first?.id === second?.id && sameRuneWorkspace(first, second)
}
