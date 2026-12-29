#!/usr/bin/env node
import { installNavigator } from './service'

function log(message: string) {
  process.stdout.write(`${message}\n`)
}

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== '--install') {
    log('Use --install to install or update Navigator for local OpenCode V2 (TUI, server and Rune).')
    process.exitCode = 1

    return
  }

  const result = await installNavigator(undefined, { action: 'setup' }, log)

  log(
    result.installed
      ? `Installed Navigator ${result.version}. Restart OpenCode and review its trust prompt.`
      : `Navigator ${result.version} is already configured.`,
  )
}

// eslint-disable-next-line unicorn/prefer-top-level-await -- The published Node executable is CommonJS.
void main().catch(() => {
  process.stderr.write(
    'Installation failed. Check network access, global V2 plugin sources, permissions and backups before retrying.\n',
  )
  process.exitCode = 1
})
