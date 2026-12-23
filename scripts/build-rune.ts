import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import metadata from '../package.json'

const bundle = await Bun.build({
  entrypoints: ['src/app/gui-rune/entry.ts'],
  target: 'browser',
  format: 'cjs',
  external: ['@opencode/plugin', '@opencode/ui'],
})

const [entry] = bundle.outputs

if (!bundle.success || !entry || bundle.outputs.length !== 1) throw new Error('Rune needs a single sandbox entry file')

const directory = await mkdtemp(join(tmpdir(), 'navigator-rune-package-'))
const manifest = await readFile(new URL('../src/app/gui-rune/plugin.toml', import.meta.url), 'utf8')

await Promise.all([
  Bun.write(join(directory, 'init.js'), entry),
  copyFile(new URL('../LICENSE', import.meta.url), join(directory, 'LICENSE')),
  writeFile(join(directory, 'plugin.toml'), `${manifest}version = "${metadata.version}"\n`),
  writeFile(
    join(directory, 'package.json'),
    `${JSON.stringify(
      {
        name: 'opencode-navigator-rune',
        version: metadata.version,
        private: true,
        exports: { './gui-experimental': './plugin.toml' },
        files: ['plugin.toml', 'init.js', 'LICENSE'],
      },
      null,
      2,
    )}\n`,
  ),
])

console.log(directory)
