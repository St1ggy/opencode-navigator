import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// oxlint-disable-next-line import-x-js/extensions -- Node executes this script directly.
import { smokeHostVersion } from './host-versions.mjs'

const root = resolve(import.meta.dirname, '..')
const version = smokeHostVersion('v2')
const arch = { arm64: 'arm64', x64: 'amd64' }[process.arch]
const [option, mode] = process.argv.slice(2)

assert.ok(arch, 'The Rune fixture requires a packaged Linux architecture.')
assert.equal(option, '--fixture')
assert.ok(['loader', 'native'].includes(mode), 'Select the loader or native fixture.')

const artifacts = mkdtempSync(join(tmpdir(), 'navigator-rune-smoke-'))
const snapshots = join(artifacts, 'provider-snapshots.json')

// eslint-disable-next-line sonarjs/no-os-command-from-path -- Use the runner's installed Bun.
writeFileSync(snapshots, execFileSync('bun', ['test/gui/rune/provider-snapshots.mjs'], { cwd: root, timeout: 30_000 }))
const image = `navigator-rune-smoke:${version}-${arch}`
const container = `navigator-rune-smoke-${randomUUID()}`

function pack(directory, required) {
  const [result] = JSON.parse(
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- Use the npm installed by the runner.
    execFileSync('npm', ['pack', '--json', '--offline', '--ignore-scripts', '--pack-destination', artifacts], {
      cwd: directory,
      encoding: 'utf8',
      timeout: 120_000,
    }),
  )
  const files = new Set(result.files.map((file) => file.path))

  for (const file of required) assert.ok(files.has(file), `${result.filename} is missing ${file}`)

  return join(artifacts, result.filename)
}

const navigator = pack(root, ['dist/tui.js', 'dist/server.js', 'dist/rpc.js', 'dist/gui-experimental.cjs'])
const fixture = pack(join(root, 'test/gui/rune/fixtures'), [
  'plugin.toml',
  'init.js',
  'session.js',
  'quota.mjs',
  'model.mjs',
])
const native =
  mode === 'native'
    ? pack(
        // eslint-disable-next-line sonarjs/no-os-command-from-path -- Use the runner's installed Bun.
        execFileSync('bun', ['scripts/build-rune.ts'], { cwd: root, encoding: 'utf8', timeout: 120_000 }).trim(),
        ['plugin.toml', 'init.js', 'LICENSE', 'icons/navigator-bookmark.svg', 'icons/navigator-bookmark-active.svg'],
      )
    : undefined

console.log(`Packaged OpenCode Rune Desktop ${version}; fixtures: ${artifacts}`)
execFileSync(
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- Use the runner's installed container engine.
  'docker',
  [
    'build',
    '--build-arg',
    `DESKTOP_ARCH=${arch}`,
    '--build-arg',
    `DESKTOP_VERSION=${version}`,
    '-f',
    'test/gui/rune/Dockerfile',
    '-t',
    image,
    '.',
  ],
  { cwd: root, stdio: 'inherit', timeout: 900_000 },
)
try {
  execFileSync(
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- Use the runner's installed container engine.
    'docker',
    [
      'run',
      '--name',
      container,
      '--rm',
      '--init',
      '--shm-size=1g',
      '-e',
      `NAVIGATOR_RUNE_RESTART_FIXTURE=${process.env.NAVIGATOR_RUNE_RESTART_FIXTURE ?? '0'}`,
      '-e',
      `NAVIGATOR_RUNE_HOT_FIXTURE=${process.env.NAVIGATOR_RUNE_HOT_FIXTURE ?? '0'}`,
      '-e',
      `NAVIGATOR_RUNE_IPV6=${process.env.NAVIGATOR_RUNE_IPV6 ?? '0'}`,
      '-e',
      `NAVIGATOR_RUNE_TLS=${process.env.NAVIGATOR_RUNE_TLS ?? '0'}`,
      '--mount',
      `type=bind,src=${navigator},dst=/input/navigator.tgz,readonly`,
      '--mount',
      `type=bind,src=${fixture},dst=/input/fixture.tgz,readonly`,
      '--mount',
      `type=bind,src=${snapshots},dst=/input/provider-snapshots.json,readonly`,
      ...(native
        ? ['--mount', `type=bind,src=${native},dst=/input/native.tgz,readonly`, '-e', 'NAVIGATOR_RUNE_NATIVE_FIXTURE=1']
        : []),
      image,
    ],
    { cwd: root, stdio: 'inherit', timeout: native ? 720_000 : 300_000 },
  )
} catch (error) {
  // Stop only this runner's disposable container if Docker timed out.
  try {
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- Use the runner's installed container engine.
    execFileSync('docker', ['stop', container], { cwd: root, stdio: 'ignore', timeout: 15_000 })
  } catch {
    // --rm can already have removed the container after a nonzero exit.
  }

  throw error
}
