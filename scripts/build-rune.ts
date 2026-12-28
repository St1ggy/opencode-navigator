import { createHash } from 'node:crypto'
import { copyFile, cp, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import metadata from '../package.json'
import { paths } from '../src/shared/lib/icon-choices/desktop'

const helper = await Bun.build({
  entrypoints: ['src/app/rune-preferences-helper/main.ts'],
  target: 'node',
  format: 'cjs',
})
const [helperEntry] = helper.outputs

if (!helper.success || !helperEntry || helper.outputs.length !== 1)
  throw new Error('Rune needs a single preferences helper')

const helperSource = await helperEntry.text()
const helperID = createHash('sha256').update(helperSource).digest('hex')
const changelog = await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8')
const bundle = await Bun.build({
  entrypoints: ['src/app/gui-rune/entry.ts'],
  target: 'browser',
  format: 'cjs',
  external: ['@opencode/plugin', '@opencode/ui'],
  define: {
    __NAVIGATOR_CHANGELOG__: JSON.stringify(changelog),
    __RUNE_PREFERENCES_SOURCE__: JSON.stringify(helperSource),
    __RUNE_PREFERENCES_FILENAME__: JSON.stringify(`preferences-${helperID}.cjs`),
  },
})

const [entry] = bundle.outputs

if (!bundle.success || !entry || bundle.outputs.length !== 1) throw new Error('Rune needs a single sandbox entry file')

const directory = await mkdtemp(join(tmpdir(), 'navigator-rune-package-'))
const manifest = await readFile(new URL('../src/app/gui-rune/plugin.toml', import.meta.url), 'utf8')

await Promise.all([
  Bun.write(join(directory, 'init.js'), entry),
  copyFile(new URL('../LICENSE', import.meta.url), join(directory, 'LICENSE')),
  cp(new URL('../src/app/gui-rune/icons', import.meta.url), join(directory, 'icons'), { recursive: true }),
  writeFile(join(directory, 'plugin.toml'), `${manifest}version = "${metadata.version}"\n`),
  writeFile(
    join(directory, 'package.json'),
    `${JSON.stringify(
      {
        name: 'opencode-navigator-rune',
        version: metadata.version,
        private: true,
        exports: { './gui-experimental': './plugin.toml' },
        files: ['plugin.toml', 'init.js', 'LICENSE', 'icons'],
      },
      null,
      2,
    )}\n`,
  ),
])

for (const [id, lines] of Object.entries(paths)) {
  const markup = lines.map((path) => `<path d="${path}"/>`).join('')

  await writeFile(
    join(directory, 'icons', `navigator-${id}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${markup}</svg>\n`,
  )
}

console.log(directory)
