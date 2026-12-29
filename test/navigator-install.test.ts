import { afterEach, beforeEach, expect, test } from 'bun:test'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { Header } from 'tar'

import { plan } from '../src/app/navigator-install/config'
import { archiveFiles, hash } from '../src/app/navigator-install/release'
import { installNavigator } from '../src/app/navigator-install/service'

const prior = '3.1.0'
const next = '3.1.1'
const manifest = readFileSync('src/app/gui-rune/plugin.toml', 'utf8')

function sample(version: string, extra = 'icons/navigator-star.svg', permissions = manifest) {
  const contents = [
    ['plugin.toml', `${permissions}version = "${version}"\n`],
    [
      'package.json',
      JSON.stringify({
        name: 'opencode-navigator-rune',
        private: true,
        version,
        exports: { './gui-experimental': './plugin.toml' },
      }),
    ],
    ['init.js', '// synthetic'],
    ['LICENSE', 'synthetic'],
    ['icons/navigator-bookmark.svg', '<svg/>'],
    [extra, 'synthetic'],
  ]
  const chunks = contents.flatMap(([name, value]) => {
    const header = Buffer.alloc(512)

    new Header({ path: `package/${name}`, size: Buffer.byteLength(value), type: 'File', mode: 0o600 }).encode(header)
    const body = Buffer.alloc(512)

    body.write(value)

    return [header, body]
  })
  const bytes = gzipSync(Buffer.concat([...chunks, Buffer.alloc(1024)]))
  const release = { version, size: bytes.length, digest: `sha256:${hash(bytes)}`, url: 'https://fixture.invalid' }

  return { bytes, release, publishedRelease: async () => release, download: async () => bytes }
}

const profile = mkdtempSync(join(tmpdir(), 'navigator-install-test-'))
const config = join(profile, 'config', 'opencode')
const cli = join(config, 'cli.json')
const server = join(config, 'opencode.jsonc')
const saved = new Map<string, string | undefined>()

beforeEach(() => {
  for (const key of [
    'XDG_CONFIG_HOME',
    'XDG_DATA_HOME',
    'OPENCODE_CONFIG',
    'OPENCODE_CONFIG_DIR',
    'OPENCODE_CONFIG_CONTENT',
    'OPENCODE_CLI_CONFIG_CONTENT',
  ]) {
    saved.set(key, process.env[key])
    delete process.env[key]
  }
  process.env.XDG_CONFIG_HOME = join(profile, 'config')
  process.env.XDG_DATA_HOME = join(profile, 'data')

  mkdirSync(config, { recursive: true })
  writeFileSync(server, '{\n// unchanged\n"plugin":["other",], "experimental":{"todo":true}\n}')
  const source = join(profile, 'linked.json')

  writeFileSync(source, '{"theme":"custom","plugins":[]}')
  symlinkSync(source, cli)
})
afterEach(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  rmSync(profile, { recursive: true, force: true })
})

const quiet = () => {}

test('a fresh profile gets matching V2 pins; concurrent installers and downgrades are refused', async () => {
  rmSync(cli)
  rmSync(server)
  const request = await setup()
  const { root, directory } = plan(next)
  const lock = join(root, 'install.lock')

  expect(JSON.parse(readFileSync(cli, 'utf8')).plugins).toEqual([{ package: `opencode-navigator@${prior}` }])
  expect(JSON.parse(readFileSync(join(config, 'opencode.json'), 'utf8')).plugins).toEqual([
    { package: `opencode-navigator@${prior}` },
    { package: join(root, 'rune', prior) },
  ])
  expect(() => plan('3.0.0')).toThrow()
  mkdirSync(lock)
  await expect(installNavigator(prior, request, quiet, sample(next))).rejects.toThrow()
  expect(existsSync(directory)).toBe(false)
  expect(existsSync(lock)).toBe(true)
})

async function setup() {
  await installNavigator(undefined, { action: 'setup' }, quiet, sample(prior))
  const offer = await installNavigator(prior, { action: 'check' }, quiet, sample(next))

  return { action: 'install' as const, token: offer.token!, unattended: false }
}

test('one installer preserves symlinks, JSONC and unrelated preferences and backs up both sources', async () => {
  const request = await setup()
  const before = readFileSync(server, 'utf8')
  const { root } = plan(next)

  expect(before).toContain('// unchanged')
  expect(before).toContain('"other",')
  expect(readFileSync(cli, 'utf8')).toContain('"theme":"custom"')
  const result = await installNavigator(prior, request, quiet, sample(next))

  expect(result.installed).toBe(true)
  expect(lstatSync(cli).isSymbolicLink()).toBe(true)
  expect(readFileSync(server, 'utf8')).toBe(before.replaceAll(prior, () => next))
  expect(plan(next, next).old).toBe(next)
  const backups = join(root, 'backups')
  const latest = readdirSync(backups).find((name) => name.startsWith(`before-${next}-`))!

  expect(readFileSync(join(backups, latest, 'opencode.jsonc'), 'utf8')).toBe(before)
  expect(existsSync(join(root, 'rune', prior, 'init.js'))).toBe(true)
  expect((await installNavigator(undefined, { action: 'setup' }, quiet, sample(next))).installed).toBeUndefined()
})

test('a concurrent edit during the second write rolls back the first pin without overwriting the external change', async () => {
  const request = await setup()
  const original = readFileSync(cli, 'utf8')
  const changed = `${readFileSync(server, 'utf8')}\n// concurrent\n`
  const target = plan(next)

  await expect(
    installNavigator(
      prior,
      request,
      (message) => {
        if (message.startsWith('Updating server')) writeFileSync(server, changed)
      },
      sample(next),
    ),
  ).rejects.toThrow()
  expect(readFileSync(cli, 'utf8')).toBe(original)
  expect(readFileSync(server, 'utf8')).toBe(changed)
  expect(existsSync(target.directory)).toBe(false)
  await expect(installNavigator(prior, request, quiet, sample(next))).rejects.toThrow()
})

test('automatic installation requires explicit opt-in and rechecks it after download', async () => {
  const request = { ...(await setup()), unattended: true }

  await expect(installNavigator(prior, request, quiet, sample(next))).rejects.toThrow()
  await installNavigator(prior, { action: 'automatic', enabled: true }, quiet)
  const remote = sample(next)

  await expect(
    installNavigator(prior, request, quiet, {
      ...remote,
      download: async () => {
        await installNavigator(prior, { action: 'automatic', enabled: false }, quiet)

        return remote.bytes
      },
    }),
  ).rejects.toThrow()
  expect(plan(next).old).toBe(prior)
  await installNavigator(prior, { action: 'automatic', enabled: true }, quiet)
  await installNavigator(prior, request, quiet, remote)
  expect(plan(next).old).toBe(next)
})

test('reject substitution, corrupt archives, traversal, duplicates and ambiguous pins', async () => {
  const request = await setup()

  await expect(installNavigator(prior, request, quiet, sample('3.1.2'))).rejects.toThrow()
  const { bytes, release } = sample(next)
  const escalation = sample(next, undefined, manifest.replace('"process"', '"process", "workspace-write"'))

  expect(() => archiveFiles(escalation.release, escalation.bytes)).toThrow()

  expect(() => archiveFiles(release, Buffer.alloc(bytes.length))).toThrow()
  for (const entry of ['../other', 'init.js', 'icons/other.svg']) {
    const invalid = sample(next, entry)

    expect(() => archiveFiles(invalid.release, invalid.bytes)).toThrow()
  }
  writeFileSync(cli, JSON.stringify({ plugins: Array.from({ length: 2 }, () => `opencode-navigator@${prior}`) }))
  expect(() => plan(next)).toThrow()
})
