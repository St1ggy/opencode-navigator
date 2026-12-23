import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { api, command, environment, mainSha } from './github'

type ReleaseAsset = { name: string; state: string; size: number; digest: string | null }

type Release = {
  id: number
  tag_name: string
  target_commitish: string
  upload_url: string
  draft: boolean
  prerelease: boolean
  assets: ReleaseAsset[]
}

const repository = environment('GITHUB_REPOSITORY')
const sha = environment('RELEASE_SHA')
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
const tag = `v${version}`

assert.match(version, /^\d+\.\d+\.\d+$/u)
assert.match(sha, /^[a-f\d]{40}$/u)
assert.equal(mainSha(repository), sha, 'Main changed after final CI; do not publish a stale release')
assert.equal(command('git', ['rev-parse', 'HEAD']), sha)

const archiveName = `opencode-navigator-rune-${version}.tgz`
const archivePath = join(environment('RUNNER_TEMP'), 'navigator-rune', archiveName)
const archive = readFileSync(archivePath)
const digest = `sha256:${createHash('sha256').update(archive).digest('hex')}`
const releasesRoute = `repos/${repository}/releases`
const releases = api<Release[]>(`${releasesRoute}?per_page=100`)
const existing = releases.find((release) => release.tag_name === tag)
const localTag = command('git', ['tag', '--list', tag])

if (localTag) assert.equal(command('git', ['rev-parse', `${tag}^0`]), sha, 'Existing tag points elsewhere')

function assertArchive(asset: ReleaseAsset | undefined) {
  assert.ok(asset, `Missing ${archiveName}`)
  assert.equal(asset.name, archiveName)
  assert.equal(asset.state, 'uploaded')
  assert.equal(asset.size, archive.length)
  assert.equal(asset.digest, digest, 'The release asset differs from the verified Rune build')
}

function createDraft() {
  const previous = releases.find((release) => !release.draft && !release.prerelease)

  assert.ok(previous, 'The first release needs a separate bootstrap')
  const generated = api<{ body: string }>(`${releasesRoute}/generate-notes`, 'POST', {
    tag_name: tag,
    target_commitish: sha,
    previous_tag_name: previous.tag_name,
  })
  const changelog = readFileSync('CHANGELOG.md', 'utf8')
  const start = changelog.indexOf(`## [${version}] - `)

  assert.ok(start !== -1, 'Missing shipped changelog heading')
  const section = changelog.slice(start).split('\n## [', 1)[0].split('\n').slice(1).join('\n').trim()
  const notes = [
    section && `## Highlights\n\n${section}`,
    [
      '## Upgrade notes',
      `On OpenCode Desktop 2.6 and later, download \`${archiveName}\` and follow the [Rune setup](https://github.com/${repository}/blob/${tag}/README.md#rune-desktop).`,
      'Restart OpenCode after updating Navigator. The existing Navigator Corners font requirement and Text fallback are unchanged.',
    ].join('\n\n'),
    generated.body,
  ]
    .filter(Boolean)
    .join('\n\n')

  assert.ok(!/[\u{0400}-\u{04FF}]|yandex-team\./u.test(notes), 'Release notes contain private/non-English content')
  assert.equal(mainSha(repository), sha, 'Main changed while generating release notes')

  if (!localTag) {
    // Atomic creation fails on a conflicting tag; never force-update a tag.
    api(`repos/${repository}/git/refs`, 'POST', { ref: `refs/tags/${tag}`, sha })
  }

  assert.equal(api<{ sha: string }>(`repos/${repository}/commits/${tag}`).sha, sha)

  return api<Release>(releasesRoute, 'POST', {
    tag_name: tag,
    target_commitish: sha,
    name: tag,
    body: notes,
    draft: true,
    prerelease: false,
  })
}

const release = existing ?? createDraft()
const asset = release.assets.find((entry) => entry.name === archiveName)

assert.ok(!release.prerelease, 'The release must target the stable channel')
assert.equal(api<{ sha: string }>(`repos/${repository}/commits/${tag}`).sha, sha)

if (release.draft) {
  assert.equal(release.target_commitish, sha)

  if (asset) {
    assertArchive(asset)
  } else {
    const upload = new URL(release.upload_url.replace(/\{\?name,label\}$/u, ''))

    assert.equal(upload.href, `https://uploads.github.com/${releasesRoute}/${release.id}/assets`)
    upload.searchParams.set('name', archiveName)
    const args = [
      'api',
      upload.href,
      '--method',
      'POST',
      '-H',
      'Content-Type: application/gzip',
      '--input',
      archivePath,
    ]
    const uploaded = JSON.parse(command('gh', args)) as ReleaseAsset

    assertArchive(uploaded)
  }

  assert.equal(mainSha(repository), sha, 'Main changed while preparing the release')
  api(`${releasesRoute}/${release.id}`, 'PATCH', { draft: false })
}

const published = api<Release>(`${releasesRoute}/tags/${tag}`)

assert.equal(published.id, release.id)
assert.ok(!published.draft && !published.prerelease)
assertArchive(published.assets.find((entry) => entry.name === archiveName))
