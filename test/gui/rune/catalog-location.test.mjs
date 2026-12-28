import { expect, mock, test } from 'bun:test'

import { createRuneMcp } from '../../../src/app/gui-rune/mcp'

function fixture() {
  const session = { id: 's', serverId: 'selected', directory: '/project' }
  const signal = { Connect: mock() }
  const data = [{ name: 'shared', status: { status: 'disabled' } }]
  const own = { location: { directory: session.directory }, data }
  const foreign = { location: { directory: '/other' }, data }
  const resource = { status: 'ready', json: own }
  const request = mock(async () => ({ ok: true, json: foreign }))
  const remember = mock()
  const context = {
    CreateSignal: () => ({ Fire: mock() }),
    Disposing: signal,
    services: {
      Servers: { List: () => [{ key: session.serverId, state: 'ready' }] },
      Sessions: { RoutedChanged: signal },
      Server: {
        Connected: signal,
        OnEvent: () => signal,
        EncodeUri: encodeURIComponent,
        IsLive: () => true,
        CanWrite: () => true,
        Resource: () => resource,
        RequestAsync: request,
      },
    },
  }
  const mcp = createRuneMcp(context, () => session, remember)

  return { panel: () => mcp.panel(session), resource, foreign, request, remember }
}

test('foreign MCP rows cannot replace the catalog or authorize a previously rendered switch', async () => {
  const host = fixture()
  const panel = host.panel()

  expect(panel.rows[0].name).toBe('shared')
  host.resource.json = host.foreign
  await panel.setConnected('shared', true)
  expect(host.remember).not.toHaveBeenCalled()
  expect(host.request).not.toHaveBeenCalled()
  expect(host.panel()).toMatchObject({ rows: undefined, writable: false, catalog: { status: 'error' } })
})

test('a matching MCP preview from another directory cannot persist or dispatch a group', async () => {
  const host = fixture()

  await expect(host.panel().applyGroup({ shared: 'enabled' }, [{ name: 'shared', action: 'connect' }])).rejects.toThrow(
    'catalog',
  )
  expect(host.remember).not.toHaveBeenCalled()
  expect(host.request.mock.calls.map(([method]) => method)).toEqual(['GET'])
})
