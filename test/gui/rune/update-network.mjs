// Preloaded only by the synthetic updater process in the isolated Desktop.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const version = process.env.NAVIGATOR_TEST_NEXT
const repo = 'St1ggy/opencode-navigator'
const tag = `v${version}`
const api = `https://api.github.com/repos/${repo}`
const name = `opencode-navigator-rune-${version}.tgz`
const url = `https://github.com/${repo}/releases/download/${tag}/${name}`
const bytes = readFileSync(join(process.env.HOME, 'update.tgz'))
const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const sha = 'a'.repeat(40)

// eslint-disable-next-line unicorn-js/no-global-object-property-assignment -- This isolated preload must intercept every helper fetch.
globalThis.fetch = async (target) => {
  if (target === 'https://registry.npmjs.org/opencode-navigator/latest')
    return Response.json({ name: 'opencode-navigator', version, gitHead: sha })

  if (target === `${api}/commits/${tag}`) return Response.json({ sha })

  if (target === `${api}/releases/latest`)
    return Response.json({
      tag_name: tag,
      html_url: `https://github.com/${repo}/releases/tag/${tag}`,
      draft: false,
      prerelease: false,
      assets: [{ name, digest, state: 'uploaded', size: bytes.length, browser_download_url: url }],
    })

  if (target !== url) throw new Error('Unexpected request')

  return Object.defineProperty(new Response(bytes), 'url', { value: url })
}
