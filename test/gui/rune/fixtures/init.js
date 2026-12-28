/* eslint-disable typescript/no-require-imports, unicorn/prefer-module -- Rune loads CommonJS in its sandbox. */
const plugin = require('@opencode/plugin')
const ui = require('@opencode/ui')
const { seedMonitoringSession } = require('./session')

module.exports = plugin.defineWindow((ctx) => {
  const Layout = ctx.GetService('Layout')
  const Server = ctx.GetService('Server')
  const Servers = ctx.GetService('Servers')
  const Sessions = ctx.GetService('Sessions')
  const Tabs = ctx.GetService('Tabs')
  const Toast = ctx.GetService('Toast')
  const Commands = ctx.GetService('Commands')
  const Composer = ctx.GetService('Composer')
  const Models = ctx.GetService('Models')
  const Timeline = ctx.GetService('Timeline')
  const Theme = ctx.GetService('Theme')
  const endpoint = ctx.options.endpoint
  const project = typeof ctx.options.project === 'string' ? ctx.options.project : undefined
  const remoteKey = `${ctx.id}:synthetic-remote`
  const reverted = ctx.CreateSignal()
  const endpointChanged = ctx.CreateSignal()

  let connections = 0
  let routes = 0
  let updates = 0

  Server.Connected.Connect(() => {
    connections++
    endpointChanged.Fire()
  })
  Sessions.RoutedChanged.Connect(() => {
    routes++
    endpointChanged.Fire()
  })
  Server.OnEvent('config.updated', { server: '*' }).Connect(() => {
    updates++
    endpointChanged.Fire()
  })
  let hasRevert = false
  /**
   * @type {ThemeScheme | undefined}
   */
  let originalScheme

  if (endpoint && typeof endpoint === 'object' && 'url' in endpoint && typeof endpoint.url === 'string') {
    const source = ctx.AddServerSource({ id: 'fixture', title: 'Synthetic Rune test servers' })
    const password = 'password' in endpoint && typeof endpoint.password === 'string' ? endpoint.password : undefined

    source.SetEntries(
      [{ id: 'synthetic-remote', name: 'Synthetic remote', state: 'ready', http: { url: endpoint.url, password } }],
      true,
    )
  }

  /**
   * @type {{ id: string, server: string } | undefined}
   */
  let probe
  /**
   * @type {string | undefined}
   */
  let remoteSession
  /**
   * @type {string | undefined}
   */
  let remoteChild

  let resumed = false
  let seeded = false
  let catalogReady = false

  async function seedCatalog() {
    const id = 'ses_fixture_rune_todo'

    for (let index = 0; index < 16; index++) {
      await createChild('local', id, `Scroll child ${index}`)
    }
    catalogReady = true
    reverted.Fire()
  }

  /**
   * @param {string} server
   * @param {string} parentID
   * @param {string} title
   */
  async function createChild(server, parentID, title) {
    const response = await Server.RequestAsync(
      'POST',
      '/api/session',
      { parentID, title, ...(project && { location: { directory: project } }) },
      { server },
    )
    const id = response.json?.data?.id

    if (!response.ok || typeof id !== 'string' || response.json.data.parentID !== parentID)
      throw new Error(`Could not create synthetic child: ${response.status}`)

    return id
  }

  /**
   * @param {Session} session
   */
  async function toggleRevert(session) {
    const path = `/api/session/${Server.EncodeUri(session.id)}/revert`
    const options = { server: session.serverId }
    const response = hasRevert
      ? await Server.RequestAsync('DELETE', path, undefined, options)
      : await Server.RequestAsync(
          'POST',
          `${path}/stage`,
          { messageID: 'msg_fixture_execute_latest', files: false },
          options,
        )

    if (!response.ok) {
      Toast.Show({ title: `Synthetic revert failed: ${response.status}`, variant: 'error' })

      return
    }

    hasRevert = !hasRevert
    reverted.Fire()
  }

  /**
   * @param {Session} session
   */
  async function routeRemote(session) {
    try {
      if (resumed && !remoteSession) {
        // Reuse the original transcript. Deliberately drift from its saved
        // Worktree before Navigator sees the remote route.
        const query = `location%5Bdirectory%5D=${Server.EncodeUri(session.directory)}`
        const response = await Server.RequestAsync(
          'POST',
          `/api/experimental/mcp/synthetic-shared-mcp/connect?${query}`,
          undefined,
          { server: remoteKey },
        )

        if (!response.ok) throw new Error(`Could not prepare remote connection: ${response.status}`)

        remoteSession = 'ses_fixture_remote_compact'
      }

      if (!remoteSession) {
        const created = await Server.RequestAsync(
          'POST',
          '/api/session',
          { title: 'Synthetic Rune remote session', location: { directory: session.directory } },
          { server: remoteKey },
        )
        const remote = created.json?.data

        if (!created.ok || typeof remote?.id !== 'string' || remote.location?.directory !== session.directory)
          throw new Error(`Could not create session in the same directory: ${created.status}`)

        const imported = await Server.RequestAsync(
          'POST',
          '/api/experimental/session/import',
          {
            info: { ...remote, id: 'ses_fixture_remote_compact' },
            location: remote.location,
            messages: [
              {
                id: 'msg_fixture_remote_prompt',
                type: 'user',
                text: 'Synthetic remote prompt',
                time: { created: Date.now() - 2000 },
              },
              {
                id: 'msg_fixture_remote_answer',
                type: 'assistant',
                agent: 'build',
                model: { providerID: 'synthetic', id: 'synthetic' },
                time: { created: Date.now() - 1000, completed: Date.now() - 900 },
                content: [{ type: 'text', text: 'Synthetic remote answer' }],
              },
            ],
          },
          { server: remoteKey },
        )

        if (!imported.ok || imported.json?.data?.id !== 'ses_fixture_remote_compact')
          throw new Error(`Could not seed remote history: ${imported.status}`)

        remoteSession = 'ses_fixture_remote_compact'
        remoteChild = await createChild(remoteKey, remoteSession, 'Synthetic remote Subagent')
      }

      if (!remoteSession || !Tabs.Open({ server: remoteKey, sessionId: remoteSession }))
        throw new Error('Could not route remote session')
    } catch (error) {
      Toast.Show({ title: 'Rune remote session failed', description: String(error), variant: 'error' })
    }
  }

  async function runSyntheticSubagent() {
    if (!remoteChild || Sessions.Routed()?.id !== remoteSession || Servers.Current() !== remoteKey) return

    const response = await Server.RequestAsync(
      'POST',
      `/api/session/${Server.EncodeUri(remoteChild)}/prompt`,
      { text: 'Synthetic HTTP fixture only' },
      { server: remoteKey },
    )

    if (!response.ok) Toast.Show({ title: `Synthetic Subagent could not start: ${response.status}`, variant: 'error' })
  }

  async function selectCodex() {
    const response = await Server.RequestAsync(
      'POST',
      '/api/credential',
      {
        integrationID: 'openai',
        activate: true,
        value: {
          type: 'oauth',
          methodID: 'chatgpt-browser',
          access: 'synthetic-access',
          refresh: 'synthetic-refresh',
          expires: 1_900_000_000_000,
          metadata: {},
        },
      },
      { server: 'local' },
    )

    if (response.ok) Composer.SetModel('synthetic-codex', 'synthetic-model')
    else Toast.Show({ title: 'Synthetic Codex setup failed', variant: 'error' })
  }

  /**
   * @param {boolean | null} local
   */
  function codexControl(local) {
    if (!local || !endpoint) return null

    return ui.button({
      key: 'select-codex',
      text: 'Codex',
      disabled: !Models.Get('synthetic-codex', 'synthetic-model').modelName,
      onPress: () => void selectCodex(),
    })
  }

  function quotaModelControl() {
    const model = Composer.Model()
    const samples = [
      'venice',
      'zai-coding-plan',
      'kimi-code-plan-cn',
      'kimi-code-plan-global',
      'chutes',
      'ollama-cloud',
      'huggingface',
      'console',
      'opencode-go',
    ].map((id) => `quota-${id}`)
    const next = samples[samples.indexOf(model?.modelId ?? '') + 1]
    const modelName = model ? `${model.providerId}/${model.modelId}` : 'unavailable'
    const ready = Boolean(
      Models.Get('synthetic', 'synthetic').modelName && Models.Get('synthetic', 'synthetic-other').modelName,
    )

    return ui.row({ gap: 8 }, [
      ui.button({
        key: 'navigator-rune-next-sample',
        text: 'Next',
        disabled: !next || !Models.Get('synthetic', next).modelName,
        onPress: () => {
          if (next) Composer.SetModel('synthetic', next)
        },
      }),
      ui.button({
        key: 'navigator-rune-quota-model',
        text: 'Select quota model',
        disabled: !ready,
        onPress: () => Composer.SetModel('synthetic', 'synthetic'),
      }),
      ui.button({
        key: 'navigator-rune-alt-quota-model',
        text: 'Select alternate model',
        disabled: !ready,
        onPress: () => Composer.SetModel('synthetic', 'synthetic-other'),
      }),
      ui.text(ready ? 'Quota fixture catalog ready' : 'Waiting for quota fixture catalog'),
      ui.text(`Quota fixture model: ${modelName}`),
      ui.button({
        key: 'navigator-rune-console',
        text: model?.providerId === 'synthetic-console' ? 'Go' : 'Console',
        disabled: !Models.Get('synthetic-console', 'workspace').modelName,
        onPress: () =>
          Composer.SetModel(
            model?.providerId === 'synthetic-console' ? 'opencode-go' : 'synthetic-console',
            'workspace',
          ),
      }),
      ui.button({
        key: 'navigator-rune-run-subagent',
        text: 'Run synthetic Subagent',
        disabled: !remoteChild,
        onPress: () => void runSyntheticSubagent(),
      }),
    ])
  }

  /**
   * @param {boolean} visible
   */
  function themeControl(visible) {
    if (!visible || Layout.Narrow() || typeof Theme.Scheme !== 'function' || typeof Theme.SetScheme !== 'function')
      return null

    const scheme = Theme.Scheme()

    return ui.row({ gap: 6 }, [
      ui.button({
        key: 'navigator-rune-theme-test',
        text: 'Theme test',
        onPress: () => {
          if (originalScheme) {
            Theme.SetScheme(originalScheme)
            originalScheme = undefined
          } else {
            originalScheme = scheme
            Theme.SetScheme(Theme.IsDark() ? 'light' : 'dark')
          }
        },
      }),
      ui.text(`${Theme.IsDark() ? 'Dark' : 'Light'} ${Theme.Resolve('surface-1')}`, {
        key: 'navigator-rune-fixture-palette',
      }),
    ])
  }

  function catalogControl() {
    if (!resumed) return null

    return ui.button({
      key: 'seed-catalog',
      text: catalogReady ? 'Catalog seeded' : 'Seed catalog',
      disabled: catalogReady,
      onPress: () => void seedCatalog(),
    })
  }

  function readyAddress() {
    return Servers.List().find(
      (item) => /^https?:\/\/(?:127\.0\.0\.1|\[::1\]):\d+$/u.test(item.key) && item.state === 'ready',
    )
  }

  /**
   * @param {Session | null} session
   */
  function addressControl(session) {
    if (!session || !probe) return

    const address = readyAddress()

    if (address && session.serverId === address.key) {
      const local = probe

      return ui.row({ gap: 6 }, [
        ui.button({
          key: 'open-address-panel',
          text: `Address panel: ${Servers.Endpoint(address.key)?.sameMachine}`,
          onPress: () => Layout.OpenPanel('opencode-navigator-rune:navigator', { sessionId: session.id }),
        }),
        ui.button({
          key: 'leave-address',
          text: 'Return to local',
          onPress: () => Tabs.Open({ server: local.server, sessionId: local.id }),
        }),
      ])
    }

    if (address && seeded && session.id === probe.id) {
      const open = async () => {
        const response = await Server.RequestAsync(
          'POST',
          '/api/session',
          { title: 'Address fixture', location: { directory: session.directory } },
          { server: address.key },
        )

        if (response.ok) Tabs.Open({ server: address.key, sessionId: response.json.data.id })
      }

      return ui.button({
        key: 'open-address-session',
        text: 'Open address session',
        onPress: () => void open(),
      })
    }
  }

  function reopenAddress() {
    if (seeded || !resumed || !remoteSession) return null

    const address = readyAddress()
    const open = async () => {
      if (!address || !project || !remoteSession) return

      const query = `location%5Bdirectory%5D=${Server.EncodeUri(project)}`
      const response = await Server.RequestAsync(
        'POST',
        `/api/experimental/mcp/synthetic-remote-only-mcp/connect?${query}`,
        undefined,
        { server: address.key },
      )

      if (response.ok) Tabs.Open({ server: address.key, sessionId: remoteSession })
    }

    return ui.button({
      key: 'reopen-address',
      text: 'Address',
      disabled: !address,
      onPress: () => void open(),
    })
  }

  function startLocal() {
    if (Servers.Endpoint('local')?.sameMachine) return null

    return ui.button({
      key: 'start-local',
      text: 'Start synthetic local server',
      onPress: () => Servers.Connect('local'),
    })
  }

  function timelineAnchor() {
    if (!endpoint || Layout.Narrow()) return null

    return ui.text(`Timeline anchor: ${Timeline.ActiveMessage() ?? 'none'}`)
  }

  ctx.AddSlot({
    id: 'ready',
    at: 'window.bottom',
    render: () => {
      const session = Sessions.Routed()

      const local = session && session.id === probe?.id && session.serverId === probe.server
      const remote = session && session.id === remoteSession && session.serverId === remoteKey
      const address = addressControl(session)

      if (address) return ui.row({}, [address])

      if (session && (local || remote))
        return ui.row({ gap: 8 }, [
          Layout.Narrow() ? ui.text('Synthetic narrow shell ready') : null,
          catalogControl(),
          reopenAddress(),
          ui.button({
            key: 'navigator-rune-open-panel',
            text: 'Open Rune fixture panel',
            onPress: () => Layout.OpenPanel('loader', { sessionId: session.id }),
          }),
          ui.button({
            key: 'navigator-rune-open-native',
            text: 'Open native Navigator panel',
            help: `Fixture events: connections=${connections}, routes=${routes}, config=${updates}`,
            disabled: Boolean(local) && !Servers.Endpoint('local')?.sameMachine,
            onPress: () => Layout.OpenPanel('opencode-navigator-rune:navigator', { sessionId: session.id }),
          }),
          local && endpoint
            ? ui.button({
                key: 'navigator-rune-revert',
                text: hasRevert ? 'Clear revert' : 'Stage revert',
                onPress: () => void toggleRevert(session),
              })
            : null,
          local && endpoint
            ? ui.button({
                key: 'navigator-rune-resize',
                text: 'Resize panel',
                onPress: () => Layout.ResizeSide(Layout.SideWidth() >= 400 ? 300 : 460),
              })
            : null,
          local && endpoint
            ? ui.button({
                key: 'navigator-rune-route-remote',
                text: 'Open synthetic remote session',
                disabled: Servers.List().every((server) => server.key !== remoteKey || server.state !== 'ready'),
                onPress: () => void routeRemote(session),
              })
            : null,
          remote && probe
            ? ui.button({
                key: 'navigator-rune-route-local',
                text: 'Return to synthetic local session',
                onPress: () => {
                  if (probe) Tabs.Open({ server: probe.server, sessionId: probe.id })
                },
              })
            : null,
          remote ? quotaModelControl() : null,
          local ? timelineAnchor() : null,
          codexControl(local),
          themeControl(Boolean(local)),
        ])

      const verify = ui.button({
        key: 'navigator-rune-verify',
        text: 'Verify Navigator Rune loader',
        onPress: () => {
          if (!Commands.Run('navigator-rune-loader-fixture.verify'))
            Toast.Show({ title: 'Navigator Rune command unavailable', variant: 'error' })
        },
      })

      if (!endpoint) return verify

      return ui.row({ gap: 8 }, [
        verify,
        ui.button({
          key: 'resume-remote-history',
          text: 'Resume remote history',
          disabled: Servers.List().every((server) => server.key !== remoteKey || server.state !== 'ready'),
          onPress: () => {
            remoteSession = 'ses_fixture_remote_compact'
            Tabs.Open({ server: remoteKey, sessionId: remoteSession })
          },
        }),
        !session && Servers.Current() === remoteKey && Composer.Active() && Composer.Directory()
          ? ui.text('Synthetic remote draft ready')
          : null,
        startLocal(),
        ui.button({
          key: 'navigator-rune-resume',
          text: 'Resume synthetic Navigator session',
          disabled: !Servers.Endpoint('local')?.sameMachine,
          onPress: () => {
            resumed = true
            probe = { id: 'ses_fixture_rune_todo', server: 'local' }

            if (!Tabs.Open({ server: probe.server, sessionId: probe.id })) probe = undefined
          },
        }),
      ])
    },
  })

  ctx.AddPanel({
    id: 'loader',
    title: 'Navigator Rune loader panel',
    mobile: { title: 'Navigator Rune loader panel', order: 50, kind: 'drawer' },
    render: (_view, props) => {
      const session = Sessions.Routed()

      if (!session || session.id !== props.sessionId || session.directory !== props.directory) return null

      return ui.col({ gap: 8, pad: 12 }, [
        ui.text(`Navigator Rune panel ready: ${session.title}`),
        ui.button({
          key: 'navigator-rune-open-settings',
          text: 'Open Rune fixture settings',
          onPress: () => Layout.OpenSettings('loader'),
        }),
      ])
    },
  })

  ctx.AddSettingsPage({
    id: 'loader',
    title: 'Navigator Rune loader settings',
    render: () => ui.text('Navigator Rune settings ready'),
  })

  ctx.AddCommand({
    id: 'verify',
    title: 'Verify Navigator Rune loader',
    async run() {
      try {
        const server = Servers.Current()

        if (!server) throw new Error('No current server')

        const response = await Server.RpcAsync(
          'opencode-navigator.todo',
          'list',
          { sessionID: 'synthetic-rune-loader' },
          { server },
        )

        const output = response.json?.output

        if (!response.ok || !Array.isArray(output?.todos) || output.todos.length > 0 || output.guidance !== false)
          throw new Error(
            `Unexpected Navigator RPC response: ${response.status}, fields ${Object.keys(response.json ?? {}).join(', ')}`,
          )

        const title = 'Synthetic Navigator Rune session'
        const created = await Server.RequestAsync(
          'POST',
          '/api/session',
          { title, ...(project && { location: { directory: project } }) },
          { server },
        )
        let session = created.json?.data

        if (!created.ok || typeof session?.id !== 'string' || (project && session.location?.directory !== project))
          throw new Error(`Could not create synthetic session: ${created.status}`)

        if (endpoint) {
          session = await seedMonitoringSession(Server, server, session)
          const child = await createChild(server, session.id, 'Synthetic direct Subagent')

          await createChild(server, child, 'Synthetic nested Subagent')
          seeded = true
        }

        probe = { id: session.id, server }

        if (!Tabs.Open({ server, sessionId: session.id })) {
          probe = undefined
          throw new Error('Could not route synthetic session')
        }

        Toast.Success('Navigator Rune RPC ready')
      } catch (error) {
        Toast.Show({ title: 'Navigator Rune RPC failed', description: String(error), variant: 'error' })
      }
    },
  })
})
