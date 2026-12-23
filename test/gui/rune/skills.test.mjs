import { expect, test } from 'bun:test'

import { createRuneSkills } from '../../../src/app/gui-rune/skills'

const signal = () => ({ Connect: (listener) => listener })

function fixture() {
  const skill = { id: 'catalog:lookup', name: 'lookup', path: 'skill://catalog:lookup/SKILL.md' }
  const requests = []
  const session = { id: 'ses_fixture', serverId: 'remote', directory: '/synthetic' }
  let routed = session
  let fresh = skill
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
      Servers: { List: () => [{ key: session.serverId, state: 'ready' }] },
      Sessions: {
        RoutedChanged: {
          Connect(listener) {
            changeRoute = listener
          },
        },
      },
      Server: {
        Connected: signal(),
        OnEvent: signal,
        EncodeUri: encodeURIComponent,
        IsLive: () => true,
        CanWrite: () => true,
        Resource: () => resource,
        async RequestAsync(method, path, input, options) {
          requests.push({ method, path, input, options })

          return { ok: true, json: { data: [fresh] } }
        },
      },
      Toast: {
        Show: (message) => {
          toast.push(message.title)
        },
      },
    },
  }
  const skills = createRuneSkills(context, () => routed)
  const panel = () => skills(routed)

  return {
    panel,
    open: () => panel().activate(skill),
    resource(status, cached = true) {
      resource = { status, json: cached ? { data: [skill] } : undefined }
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

test('Rune keeps the host-cached Skill rows during refresh and disables their actions until ready', async () => {
  const host = fixture()
  const { skills } = host.panel()

  host.resource('loading', false)
  expect(host.panel()).toMatchObject({ status: 'loading', skills: undefined, writable: false })

  for (const status of ['loading', 'error']) {
    host.resource(status)
    expect(host.panel()).toMatchObject({ status, skills, writable: false })
    await host.open()
  }

  expect(host.requests).toEqual([])
  host.resource('ready')
  expect(host.panel()).toMatchObject({ status: 'ready', skills, writable: true })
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
