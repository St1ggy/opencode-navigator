import { guardedResetProcess } from './reset-process'
import { currentRemoteScope } from './route'

import type { ProviderQuotaSnapshot } from '../../entities/provider-limit/quota'
import type { resetCreditOutcomeMessage } from '../../features/provider-limits/rune'
import type { UpdateRequest, UpdateResult } from '../navigator-install/contract'
import type {
  RuneCodexRequest,
  RunePreferencesRequest,
  RunePresetChange,
  RunePresetSnapshot,
} from '../rune-preferences-helper/contract'

declare const __RUNE_PREFERENCES_SOURCE__: string
declare const __RUNE_PREFERENCES_FILENAME__: string

export function createRunePreferences(context: WindowContext) {
  const { App, Process } = context.services
  let installed: Promise<string> | undefined
  let runtime: Promise<string> | undefined
  const cleanNodeEnvironment = { NODE_OPTIONS: '', NODE_PATH: '' }

  async function prepare() {
    if (typeof App.ReadDataFileAsync !== 'function' || typeof App.WriteDataFileAsync !== 'function')
      throw new Error('This Rune host cannot load the Navigator preferences helper.')

    const name = __RUNE_PREFERENCES_FILENAME__
    const source = __RUNE_PREFERENCES_SOURCE__

    if ((await App.ReadDataFileAsync(name)) !== source) {
      const result = await App.WriteDataFileAsync(name, source)

      if (!result.ok || (await App.ReadDataFileAsync(name)) !== source)
        throw new Error('Could not prepare the Navigator preferences helper.')
    }

    const root = App.PluginDataDir()

    return `${root}/${name}`
  }

  async function findNode() {
    const candidates = App.Platform === 'macos' ? ['/opt/homebrew/bin/node', '/usr/local/bin/node', 'node'] : ['node']

    for (const program of candidates) {
      const version = await Process.RunAsync({
        program,
        args: ['--version'],
        cwd: App.PluginDataDir(),
        env: cleanNodeEnvironment,
        timeout: 3,
      })

      if (version.ok && /^v\d+\.\d+\.\d+/.test(version.stdout.trim())) return program
    }

    throw new Error('Navigator presets need a local Node executable.')
  }

  async function request(input: RunePreferencesRequest, verify?: () => Promise<boolean>) {
    try {
      installed ??= prepare()
      const path = await installed

      runtime ??= findNode()
      const program = await runtime

      if (
        input.operation === 'change' &&
        'scope' in input.change &&
        input.change.scope.startsWith('[') &&
        !currentRemoteScope(input.change.scope, context.services)
      )
        throw new Error('Remote Worktree changed. Review the current settings and retry.')

      const spec = {
        program,
        args: [path],
        cwd: App.PluginDataDir(),
        stdin: JSON.stringify(input),
        env: cleanNodeEnvironment,
        timeout: input.operation === 'codex' ? 20 : 8,
      }

      if (input.operation === 'codex' && input.action === 'consume') {
        if (!verify) throw new Error('Missing live connection check')

        return guardedResetProcess(Process, spec, input, verify)
      }

      const result = await Process.RunAsync(spec)

      if (!result.ok) {
        if (result.code === undefined && !result.timedOut)
          throw new Error('Could not start the preferences helper. Navigator needs a local Node executable.')

        throw new Error('Could not read or update the shared Navigator presets. Retry.')
      }

      return result.stdout
    } catch (error) {
      installed = undefined
      runtime = undefined
      throw error
    }
  }

  return {
    async update(input: UpdateRequest, progress?: (message: string) => void): Promise<UpdateResult> {
      const path = await prepare()

      runtime ??= findNode()
      const program = await runtime
      const child = Process.Spawn({
        program,
        args: [path, '--navigator-update'],
        stdin: JSON.stringify(input),
        cwd: App.PluginDataDir(),
        env: cleanNodeEnvironment,
        timeout: 100,
      })
      let output: UpdateResult | undefined

      child.Output.Connect((stream, chunk) => {
        if (stream !== 'stdout') return

        for (const line of chunk.trim().split('\n')) {
          if (!line) continue

          const value = JSON.parse(line)

          if (typeof value.message === 'string') progress?.(value.message)

          if (value.result) output = value.result
        }
      })
      const exit = await child.WaitAsync()

      if (exit.code !== 0 || !output) throw new Error('Navigator updater failed')

      return output
    },
    async startup(): Promise<{ first: boolean; previous?: string }> {
      return JSON.parse(await request({ operation: 'startup' }))
    },
    async codex(
      input: RuneCodexRequest,
      verify?: () => Promise<boolean>,
    ): Promise<{
      snapshot?: ProviderQuotaSnapshot
      accountID?: string
      previous?: string
      pendingKey?: string
      blocked?: boolean
      outcome?: keyof typeof resetCreditOutcomeMessage
    }> {
      return JSON.parse(await request(input, verify))
    },
    async read(scope?: string): Promise<RunePresetSnapshot> {
      return JSON.parse(await request({ operation: 'read', scope })) as RunePresetSnapshot
    },
    async change(change: RunePresetChange, before?: RunePresetSnapshot) {
      const expectedPresets =
        before && JSON.stringify({ layouts: before.layouts, mcp: before.mcp, links: before.links })

      if (change.kind === 'connection-states' && change.scope.startsWith('[')) {
        if (!before?.worktree?.revision || before.worktree.persistMcp !== true)
          throw new Error('Remote connection persistence requires an enabled Worktree setting.')

        change = { ...change, expectedScope: before.worktree.revision }
      }

      if ((await request({ operation: 'change', change, expectedPresets })) !== 'true')
        throw new Error('The preferences helper did not confirm the update.')
    },
  }
}
