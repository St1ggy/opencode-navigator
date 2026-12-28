import { NAVIGATOR_PROFILES_RPC_ID } from '../../features/sidebar-settings/rpc-id'

export async function previewRuneProjectProfile(
  server: ServerService,
  session: Session,
  name: string,
  source: string,
  replace: boolean,
) {
  const response = await server.RpcAsync(
    NAVIGATOR_PROFILES_RPC_ID,
    'preview',
    { sessionID: session.id, name, source, replace },
    { server: session.serverId, directory: session.directory },
  )
  const result = response.json?.output

  if (
    !response.ok ||
    result?.file !== '.opencode/navigator.json' ||
    typeof result.token !== 'string' ||
    typeof result.after !== 'string'
  )
    throw new Error('Could not preview the project profile. Check the name, replacement setting and selected server.')

  return { file: result.file as string, after: result.after, token: result.token }
}

export async function saveRuneProjectProfile(server: ServerService, session: Session, token: string) {
  const response = await server.RpcAsync(
    NAVIGATOR_PROFILES_RPC_ID,
    'save',
    { sessionID: session.id, token },
    { server: session.serverId, directory: session.directory },
  )

  if (!response.ok || response.json?.output?.file !== '.opencode/navigator.json')
    throw new Error('The project profile could not be saved. Go back and request a new preview.')
}
