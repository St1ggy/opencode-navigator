import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { appendFile, copyFile, cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const profile = await mkdtemp(join(tmpdir(), 'navigator-rune-profile-'))
const config = join(profile, 'config', 'opencode')
const project = join(profile, 'project')
const native = process.env.NAVIGATOR_RUNE_NATIVE_FIXTURE === '1'
const nativeDirectory = join(profile, 'plugins', 'opencode-navigator-rune')
const packages = ['opencode-navigator', 'navigator-rune-loader-fixture'].map((name) =>
  join(profile, 'node_modules', name),
)

await mkdir(config, { recursive: true })
await mkdir(project)

if (native) {
  const skill = join(config, 'skills', 'synthetic-rune-skill')

  await Promise.all([mkdir(skill, { recursive: true }), mkdir(nativeDirectory, { recursive: true })])
  // Match the documented install from the GitHub Release archive.
  execFileSync('/usr/bin/tar', ['-xzf', '/input/native.tgz', '--strip-components=1', '-C', nativeDirectory])
  await writeFile(
    join(skill, 'SKILL.md'),
    '---\nname: synthetic-rune-skill\ndescription: Synthetic Rune catalog fixture\n---\n\nOnly synthetic fixture instructions.\n',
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
let remote
let wm

async function verifyDesktop(mode, hotDirectory) {
  const socket = join(profile, `rune-${mode}.sock`)
  const args = [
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
        env,
        stdio: 'inherit',
        signal: AbortSignal.timeout(150_000),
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
        { package: packages[1], ...(endpoint && { options: { endpoint } }) },
        ...(includeNative ? [{ package: nativeDirectory }] : []),
      ],
      ...(native && {
        mcp: { servers: { 'synthetic-shared-mcp': syntheticMcp, 'synthetic-local-only-mcp': syntheticMcp } },
      }),
      policies,
    }),
  )
}

try {
  let endpoint

  if (native) {
    const home = join(profile, 'remote')
    const remoteConfig = join(home, 'config', 'opencode')
    const quotaFixture = join(home, 'quota-fixture')
    const password = randomBytes(24).toString('base64url')

    await Promise.all([mkdir(remoteConfig, { recursive: true }), mkdir(quotaFixture, { recursive: true })])
    // The remote server needs only the quota RPC, not a second GUI plugin trust prompt.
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
        // The fixture only selects the loopback model; it never submits a prompt.
        policies: [...policies, { action: 'provider.use', resource: 'synthetic', effect: 'allow' }],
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
        },
        stdio: ['pipe', 'pipe', 'inherit'],
      },
    )
    const lines = createInterface({ input: remote.stdout })
    const [line] = await once(lines, 'line', { signal: AbortSignal.timeout(30_000) })
    const { url } = JSON.parse(line)

    assert.equal(new URL(url).hostname, '127.0.0.1')
    endpoint = { url, password }
  }

  await writeConfig(endpoint)
  wm = spawn('/usr/bin/openbox', { env, stdio: 'inherit' })
  await verifyDesktop(native ? 'native' : 'loader')

  if (native && process.env.NAVIGATOR_RUNE_RESTART_FIXTURE === '1') {
    await verifyDesktop('restart')
    await appendFile(join(nativeDirectory, 'init.js'), '\n// Changed fixture.\n')
    await verifyDesktop('changed')
  }

  if (native && process.env.NAVIGATOR_RUNE_HOT_FIXTURE === '1') {
    const directory = join(profile, 'hot-navigator')

    await cp(nativeDirectory, directory, { recursive: true })
    await writeConfig(endpoint, false)
    await verifyDesktop('hot', directory)
  }
} finally {
  wm?.kill()
  remote?.kill()
}
