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
  const Timeline = ctx.GetService('Timeline')
  const Theme = ctx.GetService('Theme')
  const endpoint = ctx.options.endpoint
  const remoteKey = `${ctx.id}:synthetic-remote`
  const reverted = ctx.CreateSignal()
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
   * @param {string} server
   * @param {string} parentID
   * @param {string} title
   */
  async function createChild(server, parentID, title) {
    const response = await Server.RequestAsync('POST', '/api/session', { parentID, title }, { server })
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

        remoteSession = remote.id
      }

      if (!remoteSession || !Tabs.Open({ server: remoteKey, sessionId: remoteSession }))
        throw new Error('Could not route remote session')
    } catch (error) {
      Toast.Show({ title: 'Rune remote session failed', description: String(error), variant: 'error' })
    }
  }

  function quotaModelControl() {
    const model = Composer.Model()?.modelId

    return ui.row({ gap: 8 }, [
      ui.button({
        key: 'navigator-rune-quota-model',
        text: 'Switch quota model',
        onPress: () => Composer.SetModel('synthetic', model === 'synthetic' ? 'synthetic-other' : 'synthetic'),
      }),
      ui.text(`Quota fixture model: ${model ?? 'unavailable'}`),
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

  ctx.AddSlot({
    id: 'ready',
    at: 'window.bottom',
    render: () => {
      const session = Sessions.Routed()

      const local = session && session.id === probe?.id && session.serverId === probe.server
      const remote = session && session.id === remoteSession && session.serverId === remoteKey

      if (session && (local || remote))
        return ui.row({ gap: 8 }, [
          Layout.Narrow() ? ui.text('Synthetic narrow shell ready') : null,
          ui.button({
            key: 'navigator-rune-open-panel',
            text: 'Open Rune fixture panel',
            onPress: () => Layout.OpenPanel('loader', { sessionId: session.id }),
          }),
          ui.button({
            key: 'navigator-rune-open-native',
            text: 'Open native Navigator panel',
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
          local && endpoint && !Layout.Narrow()
            ? ui.text(`Timeline anchor: ${Timeline.ActiveMessage() ?? 'none'}`)
            : null,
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
        !session && Servers.Current() === remoteKey && Composer.Active() && Composer.Directory()
          ? ui.text('Synthetic remote draft ready')
          : null,
        ui.button({
          key: 'navigator-rune-resume',
          text: 'Resume synthetic Navigator session',
          onPress: () => {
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
        const created = await Server.RequestAsync('POST', '/api/session', { title }, { server })
        let session = created.json?.data

        if (!created.ok || typeof session?.id !== 'string')
          throw new Error(`Could not create synthetic session: ${created.status}`)

        if (endpoint) {
          session = await seedMonitoringSession(Server, server, session)
          const child = await createChild(server, session.id, 'Synthetic direct Subagent')

          await createChild(server, child, 'Synthetic nested Subagent')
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
