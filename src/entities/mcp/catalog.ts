export type McpItem = {
  name: string
  status: 'connected' | 'disabled' | 'failed' | 'needs_auth' | 'needs_client_registration' | 'pending'
  error?: string
  title?: string
}

export function readMcpCatalog(data: unknown) {
  if (!Array.isArray(data)) return

  const rows = data.flatMap((server: unknown) => {
    if (!server || typeof server !== 'object' || !('name' in server) || typeof server.name !== 'string') return []

    const state = 'status' in server ? server.status : undefined
    const status = state && typeof state === 'object' && 'status' in state ? state.status : undefined
    const error = state && typeof state === 'object' && 'error' in state ? state.error : undefined

    return [{ name: server.name, status, error: typeof error === 'string' ? error : undefined }]
  })

  return rows.length === data.length ? rows : undefined
}
