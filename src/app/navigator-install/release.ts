import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { Header } from 'tar'

const repo = 'St1ggy/opencode-navigator'
const api = `https://api.github.com/repos/${repo}`
const maxBytes = 8 * 1024 * 1024

export const stable = /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/
export const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')

export type Release = { version: string; digest: string; size: number; url: string }
export type Progress = (message: string) => void

async function metadata(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'error' })

  if (!response.ok) throw new Error('Release lookup failed')

  return response.json()
}

export async function publishedRelease(): Promise<Release> {
  const [npm, release] = await Promise.all([
    metadata('https://registry.npmjs.org/opencode-navigator/latest'),
    metadata(`${api}/releases/latest`),
  ])
  const { version, gitHead } = npm
  const tag = `v${version}`

  if (
    npm.name !== 'opencode-navigator' ||
    typeof version !== 'string' ||
    !stable.test(version) ||
    !/^[a-f0-9]{40}$/.test(gitHead) ||
    release.tag_name !== tag ||
    release.draft !== false ||
    release.prerelease !== false ||
    release.html_url !== `https://github.com/${repo}/releases/tag/${tag}`
  )
    throw new Error('GitHub and npm releases do not match')

  const name = `opencode-navigator-rune-${version}.tgz`
  const url = `https://github.com/${repo}/releases/download/${tag}/${name}`
  const assets = release.assets.filter((item: { name: string }) => item.name === name)
  const [asset] = assets
  const commit = await metadata(`${api}/commits/${tag}`)

  if (
    assets.length !== 1 ||
    asset.state !== 'uploaded' ||
    asset.browser_download_url !== url ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0 ||
    asset.size > maxBytes ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
    commit.sha !== gitHead
  )
    throw new Error('Could not verify the Rune release')

  return { version, url, size: asset.size, digest: asset.digest }
}

export async function download(release: Release, progress: Progress) {
  const response = await fetch(release.url, { signal: AbortSignal.timeout(45_000) })

  if (!response.ok || !response.body || !response.url.startsWith('https://')) throw new Error('Download failed')

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  let reported = -1

  for (;;) {
    const part = await reader.read()

    if (part.done) break

    bytes += part.value.length

    if (bytes > release.size) {
      await reader.cancel()
      throw new Error('Oversized archive')
    }

    chunks.push(part.value)
    const step = Math.floor((10 * bytes) / release.size)

    if (step > reported) {
      reported = step
      progress(`Downloading Rune: ${bytes} / ${release.size} bytes`)
    }
  }

  return Buffer.concat(chunks)
}

// Accept the regular files produced by npm pack. Never pass archive paths to
// an extractor: links, extension records and additional payloads are rejected.
export function archiveFiles(release: Release, archive: Buffer) {
  if (archive.length !== release.size || `sha256:${hash(archive)}` !== release.digest)
    throw new Error('Archive integrity mismatch')

  const data = gunzipSync(archive, { maxOutputLength: maxBytes * 2 })
  const files = new Map<string, Buffer>()
  let offset = 0

  while (offset + 512 <= data.length) {
    const header = new Header(data, offset)

    if (header.nullBlock) break

    const { path, size } = header

    if (
      !header.cksumValid ||
      header.type !== 'File' ||
      !path ||
      !/^package\/(?:LICENSE|plugin\.toml|package\.json|init\.js|icons\/navigator-[a-z0-9-]+\.svg)$/.test(path) ||
      !size ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      files.size >= 256
    )
      throw new Error('Unexpected archive entry')

    const name = path.slice('package/'.length)

    offset += 512

    if (files.has(name) || offset + size > data.length) throw new Error('Invalid archive')

    files.set(name, data.subarray(offset, offset + size))
    offset += Math.ceil(size / 512) * 512
  }
  const manifest = JSON.parse(files.get('package.json')?.toString() ?? '{}')
  const plugin = files.get('plugin.toml')?.toString()

  if (
    data.length - offset < 1024 ||
    data.subarray(offset).some(Boolean) ||
    manifest.name !== 'opencode-navigator-rune' ||
    manifest.private !== true ||
    manifest.version !== release.version ||
    manifest.exports?.['./gui-experimental'] !== './plugin.toml' ||
    !files.has('init.js') ||
    !files.has('LICENSE') ||
    !files.has('icons/navigator-bookmark.svg') ||
    plugin !==
      `id = "opencode-navigator-rune"\nname = "OpenCode Navigator"\ncontract = "1.20"\ndescription = "Session monitoring for OpenCode Desktop."\ncapabilities = ["server-write", "process"]\nversion = "${release.version}"\n`
  )
    throw new Error('Unexpected Rune version or permissions')

  return files
}
