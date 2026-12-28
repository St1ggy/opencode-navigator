import { expect, mock, test } from 'bun:test'

import { createRuneMcpPreferenceWriter } from '../../../src/app/gui-rune/mcp-preferences'
import { runePresetDefaults } from '../../../src/app/gui-rune/preset-defaults'
import { currentRemoteScope, runeLocalPreferenceScope } from '../../../src/app/gui-rune/route'
import { guiPreferenceScope } from '../../../src/app/gui/adapters/preference-scope'
import { connectionStateUpdate } from '../../../src/app/rune-preferences-helper/connection-states'
import { applyPreferencesUpdate } from '../../../src/entities/preferences/model'

const session = { id: 'one', directory: '/test/project', serverId: 'dev-servers:project-a' }

test('a concurrent remote Worktree opt-out rejects an earlier MCP write under the shared reducer', () => {
  const scope = runeLocalPreferenceScope(session)
  const target = { kind: 'worktree', key: scope }
  const worktree = { behavior: { persistMcp: true } }
  const document = { user: {}, global: {}, worktrees: { [scope]: worktree } }
  const change = { kind: 'connection-states', scope, states: { shared: 'enabled' } }
  const update = connectionStateUpdate({ ...change, expectedScope: JSON.stringify(worktree) }, target)

  expect(applyPreferencesUpdate(document, update).worktrees[scope].mcp).toEqual(change.states)
  const next = applyPreferencesUpdate(document, { target, behavior: { persistMcp: false } })

  expect(() => applyPreferencesUpdate(next, update)).toThrow('Settings changed')
  expect(() => connectionStateUpdate(change, target)).toThrow('not enabled')
  expect(() =>
    connectionStateUpdate({ ...change, expectedScope: JSON.stringify(next.worktrees[scope]) }, target),
  ).toThrow('not enabled')
  expect(next.worktrees[scope].mcp).toBeUndefined()
})

test('contributed servers share exact Electron keys, keeping identical paths isolated', () => {
  const keys = new Set()

  for (const serverId of [session.serverId, 'dev-servers:project-b', 'other:project-a']) {
    const key = runeLocalPreferenceScope({ ...session, serverId })

    expect(key).toBe(
      guiPreferenceScope({
        id: session.id,
        location: { directory: session.directory },
        server: { id: serverId, local: false },
      }),
    )
    expect(JSON.parse(key)).toEqual([serverId, session.directory])
    keys.add(key)
  }
  expect(keys.size).toBe(3)
  expect(runeLocalPreferenceScope({ ...session, serverId: 'local' })).toBe(session.directory)
})

test('address Worktrees match Electron verbatim only with a matching remote endpoint', async () => {
  for (const serverId of [
    'https://fixture.example',
    'http://127.0.0.1:4096',
    'https://test-host.example:9443',
    'http://[::1]:4096',
    'https://[2001:db8::1]',
    'https://[2001:db8:1:2:3:4:5:6]:9443',
    'https://[2001:db8::]',
    'https://[1::2:0:0:3:4]',
  ]) {
    const target = { ...session, serverId }
    const endpoint = { key: serverId, url: serverId, sameMachine: false }
    const Servers = { Endpoint: () => endpoint, Current: () => serverId }
    const services = { Servers, Sessions: { Routed: () => target } }
    const key = runeLocalPreferenceScope(target, Servers)

    expect(key).toBe(
      guiPreferenceScope({
        id: target.id,
        server: { id: serverId, local: false },
        location: { directory: target.directory },
      }),
    )
    expect(currentRemoteScope(key, services)).toBe(true)
    expect(currentRemoteScope(key, { ...services, Sessions: { Routed: () => session } })).toBe(false)
    expect(runeLocalPreferenceScope(target)).toBeUndefined()
    for (const change of [{ sameMachine: true }, { key: 'other' }, { url: 'https://other.example' }]) {
      expect(runeLocalPreferenceScope(target, { Endpoint: () => ({ ...endpoint, ...change }) })).toBeUndefined()
    }

    const saved = { global: { persistMcp: true }, worktree: { persistMcp: true } }
    const prefs = {
      read: async () => {
        endpoint.sameMachine = true

        return saved
      },
      change: mock(),
    }
    const write = createRuneMcpPreferenceWriter({ services }, prefs)

    await write(target, { shared: 'enabled' }, () => true)
    expect(prefs.change).not.toHaveBeenCalled()
    expect(currentRemoteScope(key, services)).toBe(false)
  }
})

test('unverified address keys never reach private Worktree storage', async () => {
  const prefs = { read: mock(), change: mock() }
  const Servers = { Endpoint: (key) => ({ key, url: key, sameMachine: false }) }
  const write = createRuneMcpPreferenceWriter({ services: { Servers } }, prefs)

  for (const serverId of [
    'remote',
    'localhost:4096',
    'https://a:b@host',
    'https://host?key=value',
    'https://host/path',
    'https://host#fragment',
    'https://host%2fother',
    'https://host/',
    'https://host:080',
    'https://host:65536',
    'https://bad..host',
    'https://-host',
    'https://host:port',
    'https://user@host',
    'https://::1',
    'https://[::1]:65536',
    'https://[::1]@host',
    'https://[::1%25lo]',
    'https://[::01]',
    'https://[1::2::3]',
    'https://[:::1]',
    'https://[1:2:3:4:5:6:7:8:9]',
    'https://[1:2:3:4:5:6::7]',
    'https://[0:0:0:0:0:0:0:1]',
    'https://[1:0:0:2::3:4]',
    'https://[12345::1]',
    'plugin:a/b',
    'plugin:',
  ]) {
    const target = { ...session, serverId }

    expect(runeLocalPreferenceScope(target, Servers)).toBeUndefined()
    await write(target, { shared: 'enabled' }, () => true)
  }
  expect(prefs.read).not.toHaveBeenCalled()
  expect(prefs.change).not.toHaveBeenCalled()
})

test('remote MCP restore and writes require an explicit Worktree opt-in and ignore Global connections', async () => {
  const context = { services: { Server: { RpcAsync: async () => ({ ok: false }) } } }
  const saved = {
    catalog: {},
    global: { persistMcp: true, states: { local: 'enabled' } },
    worktree: { states: { shared: 'disabled' } },
  }
  const prefs = { read: async () => saved, change: mock() }
  const write = createRuneMcpPreferenceWriter(context, prefs)
  const restore = async () => {
    const { snapshot } = await runePresetDefaults(context, session, saved)

    return snapshot.restoreMcp
  }

  expect(await restore()).toBeUndefined()
  await write(session, { shared: 'enabled' }, () => true)
  expect(prefs.change).not.toHaveBeenCalled()
  saved.worktree.persistMcp = true
  expect(await restore()).toEqual({ shared: 'disabled' })
  await write(session, { shared: 'enabled' }, () => false)
  expect(prefs.change).not.toHaveBeenCalled()
  await write(session, { shared: 'enabled' }, () => true)
  expect(prefs.change).toHaveBeenCalledWith(
    { kind: 'connection-states', scope: runeLocalPreferenceScope(session), states: { shared: 'enabled' } },
    saved,
  )
})
