import { expect, mock, test } from 'bun:test'

import { createRuneConfiguration, runeConfiguration } from '../../../src/app/gui-rune/server-config'

test('Todo setup stays in place during refresh but never survives a route, failure or foreign response', () => {
  const session = { id: 'one', serverId: 'local', directory: '/test' }
  const signal = { Connect: mock() }
  let resource = { status: 'ready', json: { data: [{ type: 'document', info: {} }] } }
  const config = createRuneConfiguration(
    {
      CreateSignal: () => ({ Fire: mock() }),
      services: {
        Server: { Connected: signal, OnEvent: () => signal, Resource: () => resource, EncodeUri: encodeURIComponent },
        Servers: { List: () => [{ key: 'local', state: 'ready' }] },
        Sessions: { RoutedChanged: signal },
      },
    },
    () => session,
  )

  expect(config.read(session, []).todo).toBe(false)
  config.refresh()
  resource = { status: 'loading' }
  expect(config.read(session, []).todo).toBe(false)
  expect(config.read({ ...session, id: 'two' }, [])).toBeUndefined()
  resource = { status: 'ready', json: { location: { directory: '/other' }, data: [{ type: 'document', info: {} }] } }
  expect(config.read(session, [])).toBeNull()
  resource = { status: 'loading' }
  expect(config.read(session, [])).toBeUndefined()
  resource = { status: 'error' }
  expect(config.read(session, [])).toBeNull()
})

test('Rune reads Todo and MCP config precedence without exposing server secrets', () => {
  const first = {
    type: 'document',
    info: {
      experimental: { todo: true },
      mcp: { servers: { a: { type: 'remote', headers: { secret: 'private' } }, b: { type: 'local' } } },
    },
  }
  const last = { type: 'document', info: { experimental: {}, mcp: { servers: { a: { codemode: false } } } } }
  const result = runeConfiguration([first, { type: 'directory' }, last], ['a', 'b', 'missing'])

  expect(result.todo).toBe(false)
  expect([...result.modes]).toEqual([
    ['a', 'direct'],
    ['b', 'code'],
    ['missing', 'unknown'],
  ])
  expect(JSON.stringify(result)).not.toContain('private')
  expect(runeConfiguration([first], []).todo).toBe(true)
  expect(
    runeConfiguration([first, { type: 'document', info: { experimental: { todo: 'false' } } }], []),
  ).toBeUndefined()
  expect(runeConfiguration([], [])).toBeUndefined()
})
