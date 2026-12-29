import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { appendFile, copyFile, cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

// eslint-disable-next-line import-x-js/extensions -- The packaged fixture runs directly in Node.
import { addressTls, untrustedAddress } from './address-tls.mjs'
// eslint-disable-next-line import-x-js/extensions -- The packaged fixture runs directly in Node.
import { workspaceServer } from './workspace-server.mjs'

const profile = await mkdtemp(join(tmpdir(), 'navigator-rune-profile-'))
const config = join(profile, 'config', 'opencode')
const project = join(profile, 'project')
const remoteScope = JSON.stringify(['navigator-rune-loader-fixture:synthetic-remote', project])
const native = process.env.NAVIGATOR_RUNE_NATIVE_FIXTURE === '1'
const nativeDirectory = join(profile, 'plugins', 'opencode-navigator-rune')
const packages = ['opencode-navigator', 'navigator-rune-loader-fixture'].map((name) =>
  join(profile, 'node_modules', name),
)

await mkdir(config, { recursive: true })
await mkdir(project)

if (native) {
  const skills = join(config, 'skills')
  const skill = join(skills, 'synthetic-rune-skill')
  const longName = 'synthetic-volume-report-generator-with-a-long-name-for-layout'
  const longSkill = join(skills, longName)

  await Promise.all([
    mkdir(skill, { recursive: true }),
    mkdir(longSkill, { recursive: true }),
    mkdir(nativeDirectory, { recursive: true }),
  ])
  // Match the documented install from the GitHub Release archive.
  execFileSync('/usr/bin/tar', ['-xzf', '/input/native.tgz', '--strip-components=1', '-C', nativeDirectory])
  await writeFile(
    join(skill, 'SKILL.md'),
    `---\nname: synthetic-rune-skill\ndescription: ${'Synthetic Rune catalog fixture. This long description belongs in the review dialog. '.repeat(5).trim()}\n---\n\nOnly synthetic fixture instructions.\n`,
  )
  await writeFile(
    join(longSkill, 'SKILL.md'),
    `---\nname: ${longName}\ndescription: Synthetic long-name Skill fixture\n---\n\nOnly synthetic fixture instructions.\n`,
  )
}

// eslint-disable-next-line sonarjs/no-os-command-from-path -- Use npm from the pinned container image.
execFileSync('npm', [
  'install',
  '--prefix',
  profile,
  '--ignore-scripts',
  // This UI smoke uses a synthetic quota RPC and does not start the optional Copilot runtime.
  '--omit=optional',
  '--no-audit',
  '--no-fund',
  '--no-package-lock',
  '--no-save',
  '/input/navigator.tgz',
  '/input/fixture.tgz',
])
assert.equal(
  execFileSync('/usr/bin/dpkg-query', ['-W', '-f=${Version}', 'opencode'], { encoding: 'utf8' }),
  process.env.NAVIGATOR_DESKTOP_VERSION,
)

const isolation = {
  ...process.env,
  ACCESSIBILITY_ENABLED: '1',
  NO_AT_BRIDGE: '0',
  OPENCODE_DISABLE_AUTOUPDATE: 'true',
  OPENCODE_DISABLE_MODELS_FETCH: 'true',
  OPENCODE_DISABLE_EXTERNAL_SKILLS: 'true',
  OPENCODE_DISABLE_PROJECT_CONFIG: 'true',
}

const profileEnv = (home) => ({
  ...isolation,
  HOME: home,
  XDG_CONFIG_HOME: join(home, 'config'),
  XDG_CACHE_HOME: join(home, 'cache'),
  XDG_DATA_HOME: join(home, 'data'),
  XDG_STATE_HOME: join(home, 'state'),
})
const policies = [{ action: 'provider.use', resource: '*', effect: 'deny' }]
const syntheticMcp = {
  type: 'local',
  command: [process.execPath, '/opt/navigator-rune-smoke/mcp-fixture.mjs'],
  disabled: true,
}
const env = profileEnv(profile)

if (native) {
  env.RUNE_DIRS_ROOT = profile
  env.HARNESS_OPEN_EXTERNAL_LOG = join(profile, 'opens.jsonl')
  const changelog = await readFile(join(packages[0], 'CHANGELOG.md'), 'utf8')
  const [entry, prior] = changelog
    .split(/^## /m)
    .filter((section) => section.startsWith('[') && section.includes('\n- '))

  assert.ok(entry && prior)
  env.NAVIGATOR_TEST_PREVIOUS = prior.slice(1, prior.indexOf(']'))
  env.NAVIGATOR_TEST_CHANGELOG_VERSION = entry.slice(1, entry.indexOf(']'))
  const bin = join(profile, 'bin')
  const { version } = JSON.parse(await readFile(join(packages[0], 'package.json'), 'utf8'))
  const [major, minor, patch] = version.split('.', 3)
  const nextVersion = `${major}.${minor}.${Number(patch) + 1}`

  env.NAVIGATOR_TEST_NEXT = nextVersion
  env.NAVIGATOR_TEST_INSTALLED = version
  await writeFile(
    join(profile, 'release.json'),
    JSON.stringify({
      tagName: `v${nextVersion}`,
      url: `https://github.com/St1ggy/opencode-navigator/releases/tag/v${nextVersion}`,
      isDraft: false,
      isPrerelease: false,
      assets: [{ name: `opencode-navigator-rune-${nextVersion}.tgz`, state: 'uploaded', size: 1024 }],
    }),
  )

  await mkdir(bin)
  await writeFile(
    join(bin, 'gh'),
    `#!/bin/sh
case "$*" in
  "--version") touch "$HOME/fake-gh-ready"; exit 0 ;;
  "auth status --active --hostname github.com") test ! -f "$HOME/signed-out" ;;
  "issue create --help") echo --type ;;
  "release view --repo github.com/St1ggy/opencode-navigator --json tagName,url,isDraft,isPrerelease,assets") cat "$HOME/release.json" ;;
  "issue create --repo github.com/St1ggy/opencode-navigator --type Bug --title=Synthetic issue --body-file -")
    test -f "$HOME/allow-synthetic-report" || exit 1
    cat > "$HOME/report.txt"
    echo sent >> "$HOME/report-count"
    echo https://github.com/St1ggy/opencode-navigator/issues/123 ;;
  *) touch "$HOME/unexpected-gh-call"; exit 1 ;;
esac
`,
    { mode: 0o755 },
  )
  env.PATH = `${bin}:${process.env.PATH}`
}

let remote
let workspace
let addressed
let untrusted
let wm
let model

async function verifyDesktop(mode, hotDirectory) {
  const socket = join(profile, `rune-${mode}.sock`)
  const args = [
    ...(native ? ['--harness-writes'] : []),
    '--inspect-socket',
    socket,
    ...(hotDirectory ? ['--plugin-hot', '--plugin-dir', hotDirectory] : []),
    project,
  ]
  const desktop = spawn('/usr/bin/opencode', args, {
    cwd: project,
    env,
    stdio: 'inherit',
  })

  try {
    const inspector = spawn(
      '/usr/bin/python3',
      [
        '/opt/navigator-rune-smoke/accessibility.py',
        socket,
        mode,
        ...(hotDirectory ? [join(hotDirectory, 'init.js')] : []),
      ],
      {
        env: { ...env, NAVIGATOR_TEST_PROJECT: project },
        stdio: 'inherit',
        // The native fixture also observes a full one-minute quota refresh interval.
        signal: AbortSignal.timeout(mode === 'native' ? 420_000 : 150_000),
      },
    )
    const [exit] = await once(inspector, 'close')

    assert.equal(exit, 0, `The ${mode} Inspector smoke failed`)
    assert.equal(desktop.exitCode, null, `Rune Desktop exited before the ${mode} smoke completed`)
  } finally {
    if (desktop.exitCode === null && desktop.signalCode === null) {
      const exited = once(desktop, 'close', { signal: AbortSignal.timeout(10_000) })

      desktop.kill()
      await exited
    }
  }
}

function writeConfig(endpoint, includeNative = native) {
  return writeFile(
    join(config, 'opencode.json'),
    JSON.stringify({
      plugins: [
        { package: packages[0] },
        { package: packages[1], ...(endpoint && { options: { endpoint, project } }) },
        ...(includeNative ? [{ package: nativeDirectory }] : []),
      ],
      ...(native && {
        mcp: { servers: { 'synthetic-shared-mcp': syntheticMcp, 'synthetic-local-only-mcp': syntheticMcp } },
      }),
      policies: native
        ? [...policies, { action: 'provider.use', resource: 'synthetic-codex', effect: 'allow' }]
        : policies,
    }),
  )
}

try {
  let endpoint

  if (native) {
    const preferences = join(profile, 'state', 'opencode', 'opencode-pretty-sidebar')
    const projectConfig = join(project, '.opencode')

    await mkdir(preferences, { recursive: true })
    await writeFile(join(tmpdir(), 'navigator-synthetic-credit-details'), '1', { flag: 'wx' })
    await mkdir(projectConfig)
    await writeFile(
      join(projectConfig, 'navigator.json'),
      JSON.stringify({ fixture: 'preserve this field', behavior: { codeModePlacement: 'mcp' } }),
    )
    await writeFile(
      join(preferences, 'preferences.json'),
      JSON.stringify({
        global: { mcp: { 'synthetic-local-only-mcp': 'disabled' } },
        worktrees: {
          [project]: { behavior: { persistMcp: true }, mcp: { 'synthetic-local-only-mcp': 'enabled' } },
          [remoteScope]: { behavior: { limitsRefreshMinutes: 3 } },
        },
        user: {
          layoutPresets: {
            'Synthetic layout': { sections: { skills: false }, expanded: { todo: false } },
            'Synthetic replacement layout': { sections: { skills: true }, expanded: { todo: false } },
          },
          mcpPresets: {
            'Synthetic MCP': { 'synthetic-shared-mcp': 'enabled', 'synthetic-missing-mcp': 'disabled' },
          },
          workspaceProfiles: { 'Synthetic layout': 'Synthetic MCP', 'Synthetic replacement layout': 'Synthetic MCP' },
          mcpServerGroups: { 'synthetic-local-only-mcp': 'Synthetic bookmarked group' },
        },
      }),
    )

    const { startSyntheticModel } = await import(join(packages[1], 'model.mjs'))

    model = await startSyntheticModel()
    const home = join(profile, 'remote')
    const remoteConfig = join(home, 'config', 'opencode')
    const quotaFixture = join(home, 'quota-fixture')
    const password = randomBytes(24).toString('base64url')

    await Promise.all([mkdir(remoteConfig, { recursive: true }), mkdir(quotaFixture, { recursive: true })])
    const lookup = join(remoteConfig, 'skills', 'remote-lookup')

    await mkdir(lookup, { recursive: true })
    await writeFile(
      join(lookup, 'SKILL.md'),
      '---\nname: remote-lookup\ndescription: Remote fixture\n---\n\nSynthetic only.\n',
    )
    // Load the synthetic provider and quota RPC without a second GUI plugin trust prompt.
    await copyFile('/input/provider-snapshots.json', join(quotaFixture, 'provider-snapshots.json'))
    await copyFile(
      join(profile, 'node_modules', 'navigator-rune-loader-fixture', 'quota.mjs'),
      join(quotaFixture, 'quota.mjs'),
    )
    await writeFile(
      join(quotaFixture, 'package.json'),
      JSON.stringify({ name: 'navigator-rune-quota-fixture', private: true, exports: { './server': './quota.mjs' } }),
    )
    await writeFile(
      join(remoteConfig, 'opencode.json'),
      JSON.stringify({
        plugins: [{ package: quotaFixture }],
        mcp: { servers: { 'synthetic-shared-mcp': syntheticMcp, 'synthetic-remote-only-mcp': syntheticMcp } },
        // Only the deterministic HTTP responder can receive synthetic prompts.
        policies: [
          ...policies,
          { action: 'provider.use', resource: 'synthetic', effect: 'allow' },
          { action: 'provider.use', resource: 'synthetic-console', effect: 'allow' },
          { action: 'provider.use', resource: 'opencode-go', effect: 'allow' },
        ],
      }),
    )
    remote = spawn(
      '/usr/local/bin/navigator-rune-server',
      ['serve', '--stdio', '--hostname', '127.0.0.1', '--port', '0'],
      {
        cwd: project,
        env: {
          ...profileEnv(home),
          OPENCODE_PASSWORD: password,
          OPENCODE_SERVER_PASSWORD: password,
          NAVIGATOR_TEST_MODEL_URL: model.url,
        },
        stdio: ['pipe', 'pipe', 'inherit'],
      },
    )
    const lines = createInterface({ input: remote.stdout })
    const [line] = await once(lines, 'line', { signal: AbortSignal.timeout(30_000) })
    const { url } = JSON.parse(line)

    assert.equal(new URL(url).hostname, '127.0.0.1')
    const ipv6 = process.env.NAVIGATOR_RUNE_IPV6 === '1'
    const tls = process.env.NAVIGATOR_RUNE_TLS === '1' ? await addressTls(profile, env) : undefined

    addressed = await workspaceServer(url, project, { ipv6, tls })

    if (tls) untrusted = await untrustedAddress(profile)

    process.stdout.write(`Testing address Worktree at ${addressed.url}\n`)
    await writeFile(
      join(profile, 'address-fixture.json'),
      JSON.stringify({ address: new URL(addressed.url).origin, password, untrusted: untrusted?.url }),
      {
        mode: 0o600,
      },
    )
    workspace = await workspaceServer(url, project)
    endpoint = { url: workspace.url, password }
  }

  await writeConfig(endpoint)
  wm = spawn('/usr/bin/openbox', { env, stdio: 'inherit' })
  await verifyDesktop(native ? 'native' : 'loader')
  untrusted?.verify()

  if (native) {
    const file = join(profile, 'state', 'opencode', 'opencode-pretty-sidebar', 'preferences.json')
    const saved = JSON.parse(await readFile(file, 'utf8'))

    await assert.rejects(readFile(join(profile, 'unexpected-gh-call')), { code: 'ENOENT' })

    const calls = await readFile(join(tmpdir(), 'navigator-synthetic-codex-methods.jsonl'), 'utf8')

    assert.ok(calls.includes('account/rateLimits/read'))
    const attempts = calls
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((call) => call.method === 'account/rateLimitResetCredit/consume')

    assert.equal(attempts.length, 2)
    assert.equal(attempts[0].params.creditId, 'synthetic-expiring')
    assert.ok(attempts[0].params.idempotencyKey)
    assert.deepEqual(attempts[0].params, attempts[1].params)
    assert.equal(saved.user.pendingResetAttempt, undefined)
    assert.deepEqual(Object.values(saved.user.codexAccountBindings), ['synthetic-account'])

    assert.ok(model.requests() >= 2, 'The fixture should observe the initial synthetic request and its retry')
    assert.equal(workspace.compactRequests(), 1, 'Expected exactly one native Compact request for the remote session')
    process.stdout.write(
      'Packaged Rune verified a single Compact dispatch to the selected remote session without inference.\n',
    )
    assert.deepEqual(saved.worktrees[project].mcp, { 'synthetic-shared-mcp': 'disabled' })
    assert.deepEqual(saved.worktrees[project].layout, {
      sections: { skills: true, lsp: false },
      expanded: { mcp: true, lsp: true },
      order: ['todo', 'limits', 'subagents', 'skills', 'quick_actions', 'lsp', 'mcp', 'code_mode'],
    })
    assert.equal(saved.worktrees[project].history, undefined)
    assert.equal(saved.worktrees[project].behavior.persistMcp, true)
    assert.deepEqual(saved.worktrees[project].behavior.sectionItemLimits, { todo: 0 })
    assert.equal(saved.worktrees[project].behavior.codeModePlacement, 'section')
    assert.equal(saved.worktrees[project].behavior.toolbarOverflow, 'wrap')
    const { address, password } = JSON.parse(await readFile(join(profile, 'address-fixture.json'), 'utf8'))
    const addressScope = JSON.stringify([address, project])

    assert.ok(!JSON.stringify(saved).includes(password))
    assert.deepEqual(addressed.mutations(), [
      'synthetic-remote-only-mcp/connect',
      'synthetic-remote-only-mcp/disconnect',
    ])
    assert.deepEqual(Object.keys(saved.worktrees).sort(), [project, remoteScope, addressScope].sort())
    assert.deepEqual(saved.worktrees[addressScope], {
      behavior: { limitsRefreshMinutes: 7, persistMcp: true },
      mcp: { 'synthetic-remote-only-mcp': 'disabled' },
    })
    assert.deepEqual(saved.worktrees[remoteScope], {
      behavior: { limitsRefreshMinutes: 1, persistMcp: true },
      mcp: { 'synthetic-shared-mcp': 'disabled', 'synthetic-missing-mcp': 'disabled' },
    })
    assert.deepEqual(saved.global, {
      behavior: {
        quickActionVisibility: { 'session.rename': false },
        codeModePlacement: 'section',
        limitsRefreshMinutes: 1,
        persistMcp: false,
      },
      mcp: {
        'synthetic-local-only-mcp': 'disabled',
        'synthetic-shared-mcp': 'enabled',
        'synthetic-missing-mcp': 'disabled',
      },
    })
    assert.deepEqual(saved.user.workspaceProfiles, {
      'Synthetic layout': 'Synthetic MCP',
      'Synthetic replacement layout': 'Synthetic MCP',
    })
    assert.equal(saved.user.mcpPresets['Synthetic saved MCP']['synthetic-shared-mcp'], 'enabled')
    assert.ok(!Object.hasOwn(saved.user.layoutPresets, 'Synthetic renamed layout'))
    assert.equal(saved.user.favoriteMcpServers, undefined)
    assert.deepEqual(saved.user.mcpServerGroups, {
      'synthetic-local-only-mcp': 'Synthetic bookmarked group',
      'synthetic-shared-mcp': 'Synthetic bookmarked group',
    })
    assert.deepEqual(saved.user.favoriteQuickActions, ['session.new'])
    assert.equal(saved.user.favoriteSkills.length, 1)
    assert.ok(saved.user.favoriteSkills[0].endsWith('/synthetic-rune-skill/SKILL.md'))
    assert.deepEqual(saved.user.skillGroups, { [saved.user.favoriteSkills[0]]: 'Synthetic Skill group' })

    const projectSettings = JSON.parse(await readFile(join(project, '.opencode', 'navigator.json'), 'utf8'))

    assert.equal(projectSettings.fixture, 'preserve this field')
    assert.equal(projectSettings.behavior.codeModePlacement, 'mcp')
    assert.equal(projectSettings.layoutPresets['Synthetic project profile'].sections.skills, true)
    assert.equal(projectSettings.mcpPresets['Synthetic project profile']['synthetic-shared-mcp'], 'enabled')
    assert.equal(projectSettings.workspaceProfiles['Synthetic project profile'], 'Synthetic project profile')
    assert.equal(projectSettings.user, undefined)
  }

  if (native && process.env.NAVIGATOR_RUNE_RESTART_FIXTURE === '1') {
    const file = join(profile, 'state', 'opencode', 'opencode-pretty-sidebar', 'preferences.json')
    const saved = JSON.parse(await readFile(file, 'utf8'))

    assert.ok(saved.user.lastNavigatorVersion)
    env.NAVIGATOR_TEST_CURRENT = saved.user.lastNavigatorVersion
    saved.user.lastNavigatorVersion = env.NAVIGATOR_TEST_PREVIOUS
    saved.user.toolbarPins = [
      { kind: 'action', id: 'session.list', icon: 'search', icons: ['search', 'star', 'fork'], text: 'Sessions' },
      { kind: 'action', id: 'session.new', icon: 'plus', text: 'New conversation' },
      { kind: 'action', id: 'session.first', icon: 'arrow-up', text: 'First message' },
      {
        kind: 'skill',
        location: saved.user.favoriteSkills[0],
        name: 'synthetic-rune-skill',
        icon: 'bolt',
        icons: [],
        text: 'Lookup',
      },
    ]
    saved.global.behavior.sectionItemLimits = { mcp: 2 }
    saved.worktrees[project].behavior.sectionItemLimits.mcp = 1
    const configPath = join(config, 'opencode.json')
    const restartConfig = JSON.parse(await readFile(configPath, 'utf8'))

    for (let index = 0; index < 16; index++) {
      restartConfig.mcp.servers[`scroll-server-${index}`] = syntheticMcp
    }
    await writeFile(configPath, JSON.stringify(restartConfig))
    for (let index = 0; index < 36; index++) {
      const name = `synthetic-scroll-${String(index).padStart(2, '0')}`
      const directory = join(config, 'skills', name)

      await mkdir(directory)
      await writeFile(
        join(directory, 'SKILL.md'),
        `---\nname: ${name}\ndescription: Scroll fixture\n---\n\nSynthetic only.\n`,
      )
    }
    await writeFile(file, JSON.stringify(saved))
    const beforeRestart = workspace.mutations().length
    const addressBeforeRestart = addressed.mutations().length

    const managed = join(profile, 'managed')
    const local = join(managed, 'config', 'opencode')
    const installed = env.NAVIGATOR_TEST_INSTALLED
    const old = join(managed, 'data', 'opencode-navigator', 'rune', installed)
    const prepared = join(managed, 'package')

    await mkdir(local, { recursive: true })
    await cp(nativeDirectory, old, { recursive: true })
    await cp(nativeDirectory, prepared, { recursive: true })
    for (const name of ['package.json', 'plugin.toml']) {
      const path = join(prepared, name)
      const text = await readFile(path, 'utf8')

      await writeFile(
        path,
        text.replace(installed, () => env.NAVIGATOR_TEST_NEXT),
      )
    }
    execFileSync('/usr/bin/tar', [
      '--format=ustar',
      '--no-recursion',
      '-czf',
      join(profile, 'update.tgz'),
      '-C',
      managed,
      'package/init.js',
      'package/LICENSE',
      'package/icons/navigator-bookmark.svg',
      'package/package.json',
      'package/plugin.toml',
    ])
    const installedPin = `opencode-navigator@${installed}`

    await writeFile(join(local, 'cli.json'), JSON.stringify({ plugins: [{ package: installedPin }] }))
    await writeFile(join(local, 'opencode.json'), JSON.stringify({ plugin: [installedPin, old] }))
    const unattended = join(profile, 'unattended')

    await cp(managed, unattended, { recursive: true })
    await writeFile(
      join(unattended, 'config/opencode/opencode.json'),
      JSON.stringify({ plugin: [installedPin, join(unattended, 'data/opencode-navigator/rune', installed)] }),
    )
    await writeFile(join(unattended, 'data/opencode-navigator/automatic-updates'), 'enabled\n')
    await writeFile(
      join(profile, 'bin', 'node'),
      `#!/bin/sh
if [ "$2" = "--navigator-update" ]; then
  root="$HOME/managed"
  if [ -f "$HOME/test-auto" ]; then root="$HOME/unattended"; fi
  export XDG_CONFIG_HOME="$root/config" XDG_DATA_HOME="$root/data"
  exec "${process.execPath}" --import /opt/navigator-rune-smoke/update-network.mjs "$@"
fi
exec "${process.execPath}" "$@"
`,
      { mode: 0o755 },
    )
    await verifyDesktop('restart')
    const restarted = JSON.parse(await readFile(file, 'utf8'))

    assert.deepEqual(addressed.mutations().slice(addressBeforeRestart), [
      'synthetic-remote-only-mcp/connect',
      'synthetic-remote-only-mcp/disconnect',
    ])
    process.stdout.write('Packaged Rune verified exactly one address MCP restore after restart.\n')

    assert.deepEqual(workspace.mutations().slice(beforeRestart), [
      'synthetic-shared-mcp/connect',
      'synthetic-shared-mcp/disconnect',
    ])
    assert.deepEqual(restarted.worktrees[remoteScope], saved.worktrees[remoteScope])
    assert.equal(restarted.global.mcp['synthetic-shared-mcp'], 'enabled')
    assert.equal(restarted.worktrees[project].mcp['synthetic-shared-mcp'], 'enabled')
    process.stdout.write(
      'Packaged Rune verified remote MCP restoration after restart against conflicting Global and local states.\n',
    )
    assert.equal(restarted.user.previousNavigatorVersion, env.NAVIGATOR_TEST_PREVIOUS)
    assert.equal(restarted.user.lastNavigatorVersion, env.NAVIGATOR_TEST_CURRENT)
    assert.deepEqual(
      restarted.user.toolbarPins.map((pin) => pin.id ?? pin.name),
      ['session.new', 'session.first', 'session.list', 'synthetic-rune-skill'],
    )
    assert.equal(restarted.worktrees[project].behavior.toolbarOverflow, 'menu')
    await writeFile(join(profile, 'test-auto'), '')
    await appendFile(join(nativeDirectory, 'init.js'), '\n// Changed fixture.\n')
    await verifyDesktop('changed')
  }

  if (native && process.env.NAVIGATOR_RUNE_HOT_FIXTURE === '1') {
    const directory = join(profile, 'hot-navigator')

    await cp(nativeDirectory, directory, { recursive: true })
    await writeConfig(endpoint, false)
    await verifyDesktop('hot', directory)

    if (process.env.NAVIGATOR_RUNE_RESTART_FIXTURE === '1') {
      const autoConfig = join(profile, 'unattended/config/opencode')
      const next = `opencode-navigator@${env.NAVIGATOR_TEST_NEXT}`
      const cli = JSON.parse(await readFile(join(autoConfig, 'cli.json'), 'utf8'))
      const server = JSON.parse(await readFile(join(autoConfig, 'opencode.json'), 'utf8'))

      assert.equal(cli.plugins[0].package, next)
      assert.deepEqual(server.plugin, [
        next,
        join(profile, 'unattended/data/opencode-navigator/rune', env.NAVIGATOR_TEST_NEXT),
      ])
      process.stdout.write('Packaged Rune verified unattended installation after explicit opt-in.\n')
    }
  }
} finally {
  wm?.kill()
  remote?.kill()
  workspace?.close()
  addressed?.close()
  untrusted?.close()
  model?.close()
}
