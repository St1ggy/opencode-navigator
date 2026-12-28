import { expect, test } from 'bun:test'

import { createRuneSkillTrust } from '../../../src/app/gui-rune/skill-trust'
import { createRuneSkills } from '../../../src/app/gui-rune/skills'

const signal = () => ({ Connect: (listener) => listener })

function fixture(trusted) {
  const skill = {
    id: 'catalog:lookup',
    name: 'lookup',
    path: trusted ? '/synthetic/SKILL.md' : 'skill://catalog:lookup/SKILL.md',
  }
  const requests = []
  const session = { id: 'ses_fixture', serverId: 'remote', directory: '/synthetic' }
  let routed = session
  let fresh = skill
  let location = { directory: session.directory }
  const events = new Map()
  let reconnect
  let resource = { status: 'ready', json: { data: [skill] } }
  let changeRoute
  let confirm
  const toast = []
  const context = {
    CreateSignal: () => ({
      Fire() {
        // The test reads the panel on demand.
      },
    }),
    Disposing: signal(),
    services: {
      Dialog: {
        AnyOpen: () => false,
        ConfirmAsync: () => {
          const { promise, resolve } = Promise.withResolvers()

          confirm = resolve

          return promise
        },
      },
      Servers: { List: () => [{ key: routed.serverId, state: 'ready' }] },
      Sessions: {
        RoutedChanged: {
          Connect(listener) {
            changeRoute = listener
          },
        },
      },
      Server: {
        Connected: {
          Connect: (listener) => {
            reconnect = listener
          },
        },
        OnEvent: (name) => ({ Connect: (listener) => events.set(name, listener) }),
        EncodeUri: encodeURIComponent,
        IsLive: () => true,
        CanWrite: () => true,
        Resource: () => resource,
        async RequestAsync(method, path, input, options) {
          requests.push({ method, path, input, options })

          return { ok: true, json: { data: [fresh], location } }
        },
      },
      Toast: {
        Show: (message) => {
          toast.push(message.title)
        },
      },
    },
  }
  const skills = createRuneSkills(context, () => routed, undefined, trusted)
  const panel = () => skills(routed)

  return {
    panel,
    open: () => panel().activate(skill),
    reconnect: () => reconnect(true),
    update: (directory) => events.get('skill.updated')({ directory, serverId: routed.serverId }),
    foreign() {
      location = { directory: '/other' }
    },
    resource(status, cached = true) {
      resource = { status, json: cached ? { data: [skill], location } : undefined }
    },
    confirm: (decision) => confirm(decision),
    switchServer() {
      routed = { ...session, serverId: 'local' }
      changeRoute()
    },
    changeContent() {
      fresh = { ...skill, content: 'New content' }
    },
    requests,
    toast,
  }
}

test('only exact local Skill paths use current private trust, never MCP or another server', async () => {
  const local = { serverId: 'local', directory: '/synthetic', id: 's' }
  const remote = { ...local, serverId: 'remote' }
  const context = { services: { Servers: { Endpoint: () => ({ sameMachine: true }) } } }
  const preferences = { read: async () => ({ catalog: { trustedSkills: ['/synthetic/SKILL.md', 'skill://a'] } }) }
  const { trusted } = createRuneSkillTrust(context, () => local, preferences, {})

  expect(await trusted(local, '/synthetic/SKILL.md')).toBe(true)
  expect(await trusted(remote, '/synthetic/SKILL.md')).toBe(false)
  expect(await trusted(local, '/other/SKILL.md')).toBe(false)
  expect(await trusted(local, 'skill://a')).toBe(false)
})

test('revoking Skill trust during source validation prevents activation', async () => {
  let checks = 0
  const revoked = fixture(async () => ++checks === 1)

  revoked.switchServer()
  await revoked.open()
  expect(revoked.requests.map((r) => r.method)).toEqual(['GET'])
  const trusted = fixture(async () => true)

  trusted.switchServer()
  await trusted.open()
  expect(trusted.requests.map((r) => r.method)).toEqual(['GET', 'POST'])
})

test('Rune keeps verified Skill rows during refresh even when the host drops its cached body', async () => {
  const host = fixture()
  const { skills } = host.panel()

  host.resource('loading', false)
  expect(host.panel()).toMatchObject({ status: 'loading', skills, writable: false })

  for (const status of ['loading', 'error']) {
    host.resource(status)
    expect(host.panel()).toMatchObject({ status, skills, writable: false })
    await host.open()
  }

  expect(host.requests).toEqual([])
  host.resource('ready')
  expect(host.panel()).toMatchObject({ status: 'ready', skills, writable: true })
})

test('Skill snapshots are discarded on reconnect and server changes, even for the same path', () => {
  const host = fixture()

  expect(host.panel().skills).toHaveLength(1)
  host.reconnect()
  host.resource('loading', false)
  expect(host.panel().skills).toBeUndefined()
  host.resource('ready')
  expect(host.panel().skills).toHaveLength(1)
  host.switchServer()
  host.resource('error', false)
  expect(host.panel().skills).toBeUndefined()
})

test('a foreign directory cannot supply Skill rows or validate a pending activation', async () => {
  const host = fixture()
  const activation = host.open()

  host.foreign()
  host.confirm(true)
  await activation
  expect(host.requests.map(({ method }) => method)).toEqual(['GET'])
  host.resource('ready')
  expect(host.panel()).toMatchObject({ status: 'error', writable: false, skills: undefined })
})

test('only an update to the selected Skill catalog invalidates an open review', async () => {
  for (const directory of ['/synthetic', '/other']) {
    const host = fixture()
    const activation = host.open()

    host.update(directory)
    host.confirm(true)
    await activation
    expect(host.requests.map(({ method }) => method)).toEqual(directory === '/other' ? ['GET', 'POST'] : [])
  }
})

test('Rune rechecks confirmation and submits a Skill only to the routed server and session', async () => {
  const host = fixture()
  const cancelled = host.open()

  host.confirm(false)
  await cancelled
  expect(host.requests).toEqual([])

  const activation = host.open()

  host.confirm(true)
  await activation
  expect(host.requests).toEqual([
    {
      method: 'GET',
      path: '/api/skill?location%5Bdirectory%5D=%2Fsynthetic',
      input: undefined,
      options: { server: 'remote' },
    },
    {
      method: 'POST',
      path: '/api/experimental/session/ses_fixture/skill',
      input: { id: 'catalog:lookup', resume: true },
      options: { server: 'remote' },
    },
  ])
})

test('Rune rejects an obsolete Skill confirmation after a server or source change', async () => {
  const serverChanged = fixture()
  const oldServer = serverChanged.open()

  serverChanged.switchServer()
  serverChanged.confirm(true)
  await oldServer
  expect(serverChanged.requests).toEqual([])

  const skillChanged = fixture()
  const oldSkill = skillChanged.open()

  skillChanged.changeContent()
  skillChanged.confirm(true)
  await oldSkill
  expect(skillChanged.requests.map((request) => request.method)).toEqual(['GET'])
  expect(skillChanged.toast).toEqual(['The skill changed or is unavailable'])
})
