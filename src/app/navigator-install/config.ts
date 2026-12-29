// The UMD entry leaves dynamic requires in the standalone Node helper.
import { findNodeAtLocation, parseTree } from 'jsonc-parser/lib/esm/main'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

import { isNewerVersion } from '../../shared/lib/version'

import { hash, stable } from './release'

import type { Node, ParseError } from 'jsonc-parser/lib/esm/main'

export function locations() {
  const home = homedir()
  const config = process.env.XDG_CONFIG_HOME || join(home, '.config')
  const data = process.env.XDG_DATA_HOME || join(home, '.local/share')

  if (
    !isAbsolute(config) ||
    !isAbsolute(data) ||
    process.env.OPENCODE_CONFIG_DIR ||
    process.env.OPENCODE_CONFIG ||
    process.env.OPENCODE_CONFIG_CONTENT ||
    process.env.OPENCODE_CLI_CONFIG_CONTENT
  )
    throw new Error('Unsupported configuration override')

  return { config: join(config, 'opencode'), root: join(data, 'opencode-navigator') }
}

export function current(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false })

  if (!info) return

  if (!info.isFile() || info.nlink !== 1 || info.size > 4_000_000) throw new Error('Unsupported file')

  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(path))
}

export function configTarget(file: string) {
  return lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() ? realpathSync(file) : file
}

function document(file: string) {
  const path = configTarget(file)
  const before = current(path)
  const text = before ?? '{}\n'
  const errors: ParseError[] = []
  const root = parseTree(text, errors, { allowTrailingComma: true })

  if (errors.length > 0 || root?.type !== 'object') throw new Error('Invalid settings')

  const keys = root.children?.filter((child) => ['plugins', 'plugin'].includes(child.children?.[0].value)) ?? []

  if (keys.length > 1) throw new Error('Ambiguous plugin list')

  const key = keys[0]?.children?.[0].value ?? 'plugins'
  const list = findNodeAtLocation(root, [key])

  if (list && list.type !== 'array') throw new Error('Invalid plugin list')

  const entries = (list?.children ?? [])
    .map((node) => {
      if (
        node.type === 'object' &&
        node.children?.filter((child) => child.children?.[0].value === 'package').length !== 1
      )
        throw new Error('Ambiguous package')

      let source: Node | undefined = node

      if (node.type === 'array') source = node.children?.[0]
      else if (node.type === 'object') source = findNodeAtLocation(node, ['package'])

      if (source?.type !== 'string') throw new Error('Unsupported plugin entry')

      return source
    })
    .filter((node) => /opencode-navigator/i.test(node.value))

  return { file, path, before, text, key, root, list, entries }
}

type Document = ReturnType<typeof document>

function edit(doc: Document, packages: string[], previous: string[]) {
  const { text, root, key, list, entries } = doc

  if (entries.length !== previous.length) throw new Error('Unexpected Navigator entries')

  let after = text

  if (previous.length > 0) {
    const changes = previous.map((value, i) => {
      const node = entries.find((item) => item.value === value)

      if (!node) throw new Error('Navigator source changed')

      return { node, value: JSON.stringify(packages[i]) }
    })

    changes.sort((a, b) => b.node.offset - a.node.offset)

    for (const { node, value } of changes)
      after = after.slice(0, node.offset) + value + after.slice(node.offset + node.length)
  } else {
    const values = packages.map((value) => JSON.stringify(key === 'plugin' ? value : { package: value })).join(', ')
    const parent: Node = list ?? root
    const at = parent.offset + 1
    const addition = list ? values : `"plugins": [${values}]`

    after = text.slice(0, at) + addition + (parent.children?.length ? ', ' : '') + text.slice(at)
  }

  return { file: doc.file, path: doc.path, before: doc.before, after }
}

export function plan(version: string, running?: string) {
  if (!stable.test(version)) throw new Error('Invalid release')

  const { config, root } = locations()
  const cli = document(join(config, 'cli.json'))
  const json = document(join(config, 'opencode.json'))
  const jsonc = document(join(config, 'opencode.jsonc'))

  if (json.entries.length > 0 && jsonc.entries.length > 0) throw new Error('Multiple server sources')

  const server = jsonc.entries.length > 0 || (json.before === undefined && jsonc.before !== undefined) ? jsonc : json

  if (new Set([cli.path, json.path, jsonc.path]).size !== 3) throw new Error('Overlapping settings')

  const pin = cli.entries[0]?.value as string | undefined
  const old = pin?.split('@', 2)[1]

  if ((running && old !== running) || (pin && (!old || !stable.test(old) || pin !== `opencode-navigator@${old}`)))
    throw new Error('Unsupported Navigator pin')

  if (old && isNewerVersion(old, version)) throw new Error('Downgrade refused')

  const directory = join(root, 'rune', version)

  if (old) {
    const previous = join(root, 'rune', old)
    const info = JSON.parse(current(join(previous, 'package.json')) ?? '{}')

    if (
      !lstatSync(previous).isDirectory() ||
      info.name !== 'opencode-navigator-rune' ||
      info.version !== old ||
      !current(join(previous, 'plugin.toml'))?.includes(`version = "${old}"`) ||
      !lstatSync(join(previous, 'init.js')).isFile()
    )
      throw new Error('Unrecognized Rune installation')
  }

  const target = `opencode-navigator@${version}`
  const edits = [
    edit(cli, [target], pin ? [pin] : []),
    edit(server, [target, directory], pin ? [pin, join(root, 'rune', old!)] : []),
  ]

  return { root, directory, old, edits, revision: hash(JSON.stringify(edits)) }
}
