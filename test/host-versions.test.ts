import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import metadata from '../package.json'
import { electronSmokeHostVersion, hostVersions, smokeHostVersion } from '../scripts/host-versions.mjs'
import { publishedHost } from '../scripts/published-host.mjs'
import { requiredContexts } from '../scripts/release/guards'

test('the real-host check accepts a published release independently of the installed SDK', async () => {
  const published = '2.99.17'
  const integrity = `sha512-${'A'.repeat(86)}==`
  const registry = async () => Response.json({ version: published, dist: { integrity } })

  expect(await publishedHost('v2', registry)).toEqual({ version: published, integrity })
  expect(smokeHostVersion('v2', 'latest', published)).toBe(published)
  expect(() => smokeHostVersion('v1', 'latest', published)).toThrow()
  expect(() => smokeHostVersion('v2', 'latest', `${published}-beta.1`)).toThrow()
})

test('package admits both stable host endpoints and rejects other major lines', () => {
  for (const [line, peer] of [
    ['v1', '@opencode-ai/plugin'],
    ['v2', '@opencode/plugin'],
  ] as const) {
    const { minimum, latest } = hostVersions(line)

    expect(Bun.semver.satisfies(latest, metadata.devDependencies[peer])).toBe(true)
    for (const version of [minimum, latest]) {
      expect(Bun.semver.satisfies(version, metadata.engines.opencode)).toBe(true)
      expect(Bun.semver.satisfies(version, metadata.peerDependencies[peer])).toBe(true)
      expect(Bun.semver.satisfies(`${version}-beta.1`, metadata.engines.opencode)).toBe(false)
    }
    expect(Bun.semver.satisfies('0.0.0', metadata.peerDependencies[peer])).toBe(false)
    expect(Bun.semver.satisfies('3.0.0', metadata.peerDependencies[peer])).toBe(false)
  }
  expect(Bun.semver.satisfies('3.0.0', metadata.engines.opencode)).toBe(false)
})

test('Electron smoke targets its isolated SDK while V2 TUI uses the current SDK', () => {
  const legacy = metadata.devDependencies['@opencode/plugin-electron'].replace('npm:@opencode/plugin@', '')
  const { minimum, latest } = hostVersions('v2')

  expect(electronSmokeHostVersion('minimum', '')).toBe(minimum)
  expect(electronSmokeHostVersion('latest', '')).toBe(legacy)
  expect(electronSmokeHostVersion('latest', minimum)).toBe(minimum)
  expect(smokeHostVersion('v2', 'latest', '')).toBe(latest)
})

test('the release ruleset names stay independent of SDK upgrades', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')

  expect(requiredContexts()).toHaveLength(7)
  expect(workflow).toContain(`name: ${requiredContexts().find((context) => context.startsWith('OpenCode 1.x'))}`)
  expect(workflow).toContain(`name: ${requiredContexts().find((context) => context.startsWith('OpenCode 2.x'))}`)
})
