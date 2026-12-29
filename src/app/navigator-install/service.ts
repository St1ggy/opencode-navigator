import { plan } from './config'
import { archiveFiles, download, hash, publishedRelease } from './release'
import { automatic, commitInstallation, locked, setAutomatic } from './transaction'

import type { UpdateRequest, UpdateResult } from './contract'
import type { Progress } from './release'

const source = { publishedRelease, download }

export async function installNavigator(
  running: string | undefined,
  request: UpdateRequest | { action: 'setup' },
  progress: Progress,
  remote = source,
): Promise<UpdateResult> {
  if (running) {
    let active

    try {
      active = plan(running, running)
    } catch {
      if (request.action === 'inspect') return { managed: false, enabled: false }

      throw new Error('Unsupported installation')
    }

    if (request.action === 'inspect') return { managed: true, enabled: automatic(active.root) }

    if (request.action === 'automatic' && typeof request.enabled === 'boolean') {
      return locked(active.root, () => {
        if (plan(running, running).revision !== active.revision) throw new Error('Settings changed')

        setAutomatic(active.root, request.enabled)

        return { managed: true, enabled: automatic(active.root) }
      })
    }
  }

  progress('Checking npm and GitHub…')
  const release = await remote.publishedRelease()
  const { version } = release
  const target = plan(version, running)
  const { root, revision, old } = target
  const token = hash(JSON.stringify({ release, revision }))
  const result = { managed: true, enabled: automatic(root), version }

  if (old === version) return result

  if (request.action === 'check') return { ...result, token }

  const unattended = request.action === 'install' && request.unattended

  if (
    running &&
    (request.action !== 'install' ||
      request.token !== token ||
      typeof unattended !== 'boolean' ||
      (unattended && !result.enabled))
  )
    throw new Error('Review this update again')

  const bytes = await remote.download(release, progress)

  progress('Verifying SHA-256 and plugin permissions…')
  const files = archiveFiles(release, bytes)

  return locked(root, () => {
    if (unattended && !automatic(root)) throw new Error('Automatic updates disabled')

    const backup = commitInstallation(target, version, files, progress)

    if (!running) progress(`Backup: ${backup}`)

    return { ...result, installed: true }
  })
}
