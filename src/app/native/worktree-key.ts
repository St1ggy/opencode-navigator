// Use the original host identifiers verbatim, only after each adapter has
// verified the server identity. Never derive this key from connection options.
export function remoteWorktreeKey(serverID: string, directory: string) {
  return JSON.stringify([serverID, directory])
}
