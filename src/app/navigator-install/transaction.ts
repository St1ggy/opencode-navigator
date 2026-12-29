import { lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

import { configTarget, current, plan } from './config'

import type { Progress } from './release'

type Plan = ReturnType<typeof plan>
type Edit = Plan['edits'][number]

function directory(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 })

  if (!lstatSync(path).isDirectory()) throw new Error('Unsupported directory')
}

export function locked<T>(root: string, operation: () => T) {
  directory(root)
  const lock = join(root, 'install.lock')

  mkdirSync(lock, { mode: 0o700 })
  try {
    return operation()
  } finally {
    rmSync(lock, { recursive: true })
  }
}

function replace(path: string, before: string | undefined, after: string | undefined) {
  directory(dirname(path))
  const dir = mkdtempSync(join(dirname(path), '.navigator-'))
  const file = join(dir, 'new')

  try {
    if (after !== undefined)
      writeFileSync(file, after, {
        flag: 'wx',
        mode: lstatSync(path, { throwIfNoEntry: false })?.mode ?? 0o600,
        flush: true,
      })

    if (current(path) !== before) throw new Error('Settings changed')

    if (after === undefined) rmSync(path)
    else renameSync(file, path)
  } finally {
    rmSync(dir, { recursive: true })
  }
}

function stage(target: Plan, files: Map<string, Buffer>) {
  const parent = dirname(target.directory)

  directory(parent)
  const temp = mkdtempSync(join(parent, '.staging-'))

  try {
    directory(join(temp, 'icons'))
    for (const [name, bytes] of files) {
      const path = join(temp, name)

      writeFileSync(path, bytes, { flag: 'wx', mode: 0o600, flush: true })

      if (!readFileSync(path).equals(bytes)) throw new Error('Rune file verification failed')
    }

    if (lstatSync(target.directory, { throwIfNoEntry: false })) throw new Error('Destination exists')

    renameSync(temp, target.directory)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

export function commitInstallation(target: Plan, version: string, files: Map<string, Buffer>, progress: Progress) {
  const { root, edits } = target

  if (plan(version, target.old).revision !== target.revision) throw new Error('Installation changed')

  const backups = join(root, 'backups')

  directory(backups)
  const backup = mkdtempSync(join(backups, `before-${version}-`))

  for (const edit of edits) {
    if (edit.before !== undefined)
      writeFileSync(join(backup, basename(edit.file)), edit.before, { mode: 0o600, flush: true })
  }
  stage(target, files)
  const written: Edit[] = []

  try {
    for (const edit of edits) {
      progress(written.length > 0 ? 'Updating server and Rune…' : 'Updating TUI…')

      if (configTarget(edit.file) !== edit.path) throw new Error('Settings location changed')

      replace(edit.path, edit.before, edit.after)
      written.unshift(edit)
    }

    if (edits.some((edit) => configTarget(edit.file) !== edit.path || current(edit.path) !== edit.after))
      throw new Error('Verification failed')
  } catch (error) {
    for (const edit of written) {
      if (current(edit.path) === edit.after) replace(edit.path, edit.after, edit.before)
    }

    if (edits.every((edit) => !current(edit.path)?.includes(target.directory)))
      renameSync(target.directory, join(backup, 'unused-rune'))

    throw error
  }

  return backup
}

export function automatic(root: string) {
  return current(join(root, 'automatic-updates')) === 'enabled\n'
}

export function setAutomatic(root: string, enabled: boolean) {
  const path = join(root, 'automatic-updates')

  replace(path, current(path), enabled ? 'enabled\n' : 'disabled\n')
}
