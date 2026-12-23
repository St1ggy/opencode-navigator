import { afterEach, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import metadata from '../package.json'

const directories: string[] = []

afterEach(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true })

  directories.length = 0
})

function run(scenario: string) {
  const directory = mkdtempSync(join(tmpdir(), 'navigator-release-rune-'))
  const repository = 'St1ggy/opencode-navigator'
  const sha = 'a'.repeat(40)
  const name = `opencode-navigator-rune-${metadata.version}.tgz`
  const archive = 'synthetic Rune archive'
  const digest = `sha256:${createHash('sha256').update(archive).digest('hex')}`
  const executable = `#!${process.execPath}\n${readFileSync('test/fixtures/release-rune-command.mjs', 'utf8')}`

  directories.push(directory)
  mkdirSync(join(directory, 'bin'))
  mkdirSync(join(directory, 'navigator-rune'))

  for (const tool of ['gh', 'git']) {
    writeFileSync(join(directory, 'bin', tool), executable, { mode: 0o700 })
  }

  writeFileSync(join(directory, 'package.json'), JSON.stringify(metadata))
  writeFileSync(join(directory, 'CHANGELOG.md'), `## [${metadata.version}] - 2026-01-01\n\n- Synthetic entry.\n`)
  writeFileSync(join(directory, 'navigator-rune', name), archive)
  writeFileSync(
    join(directory, 'state.json'),
    JSON.stringify({
      scenario,
      repository,
      sha,
      version: metadata.version,
      asset: { name, size: archive.length, digest },
    }),
  )

  const result = Bun.spawnSync([process.execPath, resolve('scripts/release/publish.ts')], {
    cwd: directory,
    env: {
      ...process.env,
      PATH: `${directory}/bin:${process.env.PATH}`,
      GH_TOKEN: 'synthetic-not-a-credential',
      GITHUB_REPOSITORY: repository,
      RELEASE_SHA: sha,
      RUNNER_TEMP: directory,
    },
  })

  return { result, calls: readFileSync(join(directory, 'calls.log'), 'utf8').trim().split('\n') }
}

test('uploads and verifies the Rune asset on a draft before publishing', () => {
  const { result, calls } = run('success')

  expect(result.stderr.toString()).toBe('')
  expect(result.exitCode).toBe(0)
  expect(calls).toEqual(['create-draft', 'upload', 'publish', 'read-published'])
})

test('a matching asset on an existing draft is reused', () => {
  const { result, calls } = run('existing-draft')

  expect(result.exitCode).toBe(0)
  expect(calls).toEqual(['publish', 'read-published'])
})

test.each([
  ['wrong-digest', ['create-draft', 'upload']],
  ['main-changed', ['create-draft', 'upload']],
  ['published-without-asset', ['read-published']],
])('%s stops before publishing or rewriting an existing release', (scenario, expected) => {
  const { result, calls } = run(scenario)

  expect(result.exitCode).not.toBe(0)
  expect(calls).toEqual(expected)
})
