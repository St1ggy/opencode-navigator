import assert from 'node:assert/strict'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'

const [, executable, ...args] = process.argv
const { scenario, repository, sha, version, asset } = JSON.parse(readFileSync('state.json', 'utf8'))
const tag = `v${version}`
const route = `repos/${repository}/releases`
const release = {
  id: 1,
  tag_name: tag,
  target_commitish: sha,
  upload_url: `https://uploads.github.com/${route}/1/assets{?name,label}`,
  prerelease: false,
  draft: true,
  assets: [],
}
const uploaded = { ...asset, state: 'uploaded' }

function record(step) {
  appendFileSync('calls.log', `${step}\n`)
}

function body() {
  return JSON.parse(readFileSync(0, 'utf8'))
}

function response(endpoint, method) {
  if (endpoint.endsWith('/git/ref/heads/main')) {
    const changed = scenario === 'main-changed' && existsSync('calls.log')

    return { object: { sha: changed ? 'b'.repeat(40) : sha } }
  }

  if (endpoint.endsWith(`/commits/${tag}`)) return { sha }

  if (endpoint === `${route}?per_page=100`) {
    if (scenario === 'existing-draft') return [{ ...release, assets: [uploaded] }]

    if (scenario === 'published-without-asset') return [{ ...release, draft: false }]

    return [{ ...release, tag_name: 'v0.0.0', draft: false }]
  }

  if (endpoint === `${route}/generate-notes`) return { body: 'Synthetic GitHub notes' }

  if (endpoint === route && method === 'POST') {
    assert.equal(body().draft, true)
    record('create-draft')

    return release
  }

  if (endpoint === `https://uploads.github.com/${route}/1/assets?name=${asset.name}`) {
    assert.equal(method, 'POST')
    assert.equal(readFileSync(args.at(-1), 'utf8'), 'synthetic Rune archive')
    record('upload')

    return scenario === 'wrong-digest' ? { ...uploaded, digest: 'sha256:wrong' } : uploaded
  }

  if (endpoint === `${route}/1` && method === 'PATCH') {
    assert.deepEqual(body(), { draft: false })
    record('publish')

    return { ...release, draft: false }
  }

  if (endpoint === `${route}/tags/${tag}`) {
    record('read-published')

    return { ...release, draft: false, assets: scenario === 'published-without-asset' ? [] : [uploaded] }
  }

  throw new Error(`Unexpected request: ${method} ${endpoint}`)
}

if (basename(executable) === 'git') {
  assert.ok(['tag', 'rev-parse'].includes(args[0]))
  process.stdout.write(args[0] === 'tag' ? tag : sha)
} else {
  assert.equal(args[0], 'api')
  process.stdout.write(JSON.stringify(response(args[1], args[3])))
}
