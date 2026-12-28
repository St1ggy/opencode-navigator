import { isNewerVersion } from '../../shared/lib/version'

const repo = 'github.com/St1ggy/opencode-navigator'
const releases = `https://${repo}/releases`
const stable = /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/

export function runeArchiveRelease(data: unknown, installed: string) {
  if (!data || typeof data !== 'object' || !stable.test(installed)) return

  const release = data as Record<string, unknown>
  const tag = release.tagName

  if (typeof tag !== 'string' || !tag.startsWith('v') || !stable.test(tag.slice(1))) return

  const version = tag.slice(1)
  const page = `${releases}/tag/${tag}`

  if (release.isDraft !== false || release.isPrerelease !== false || release.url !== page) return

  if (!Array.isArray(release.assets)) return

  const name = `opencode-navigator-rune-${version}.tgz`
  const assets = release.assets.filter((asset) => asset?.name === name)

  if (
    assets.length !== 1 ||
    assets[0].state !== 'uploaded' ||
    !(Number.isSafeInteger(assets[0].size) && assets[0].size > 0)
  )
    return

  return { version, page, name, newer: isNewerVersion(version, installed) }
}

export function createRuneArchiveUpdate(context: WindowContext, installed: string) {
  const { App, Process, System, Dialog } = context.services
  const changed = context.CreateSignal()
  let busy = false
  let disposed = false
  let offer: ReturnType<typeof runeArchiveRelease>
  let description = 'Check GitHub Releases with your local GitHub CLI. Installation is manual.'

  context.Disposing.Connect(() => {
    disposed = true
  })

  async function check() {
    if (busy || disposed || Dialog.AnyOpen()) return

    const previous = offer

    busy = true
    offer = undefined
    description = 'Checking the latest Rune archive…'
    changed.Fire()
    try {
      const response = await Process.RunAsync({
        program: 'gh',
        args: ['release', 'view', '--repo', repo, '--json', 'tagName,url,isDraft,isPrerelease,assets'],
        cwd: App.PluginDataDir(),
        timeout: 15,
        env: { GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1', GH_PAGER: 'cat', GH_NO_UPDATE_NOTIFIER: '1' },
      })

      if (disposed) return

      if (!response.ok || response.timedOut) throw new Error('Release unavailable')

      const release = runeArchiveRelease(JSON.parse(response.stdout), installed)

      if (!release) throw new Error('Archive unavailable')

      if (!release.newer) {
        description =
          release.version === installed
            ? `Rune ${installed} is current.`
            : `Installed ${installed} is ahead of ${release.version}.`

        return
      }

      offer = release
      description = `Rune ${release.version} is available. Installed: ${installed}.`

      if (previous?.version !== release.version || Dialog.AnyOpen()) return

      const confirmed = await Dialog.ConfirmAsync({
        title: `Open Navigator ${release.version}?`,
        body: `Download ${release.name} from GitHub Releases. Follow the Rune installation instructions and restart Desktop. Navigator will not change your installation.`,
        confirmLabel: 'Open release',
      })

      if (confirmed && !disposed) System.OpenExternal(release.page)
    } catch {
      description = 'Could not verify the Rune archive. Check GitHub CLI access or browse releases.'
    } finally {
      busy = false

      if (!disposed) changed.Fire()
    }
  }

  const label = () => (offer ? `Review ${offer.version}` : 'Check for updates')

  return () => ({
    busy,
    description,
    label: busy ? 'Checking…' : label(),
    check: () => void check(),
    browse: () => System.OpenExternal(releases),
  })
}
