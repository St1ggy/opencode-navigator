import type { RuneCodexRequest } from '../rune-preferences-helper/contract'

export async function guardedResetProcess(
  service: ProcessService,
  spec: ProcessSpec,
  request: RuneCodexRequest,
  verify: () => Promise<boolean>,
) {
  const child = service.Spawn({
    ...spec,
    args: [...(spec.args ?? []), '--guarded-reset'],
    keepStdin: true,
    stdin: `${JSON.stringify(request)}\n`,
  })
  let challenged = false
  let accepted = false
  let output = ''

  async function respond() {
    try {
      accepted = (await verify()) && child.Running() && child.Write('yes\n', true)
    } catch {
      accepted = false
    } finally {
      if (!accepted && child.Running()) child.Kill()
    }
  }

  child.Output.Connect((stream, chunk) => {
    if (stream !== 'stdout') return

    const line = chunk.trim()

    if (!line) return

    if (line !== 'verify' || challenged) {
      if (accepted) output += line
      else child.Kill()

      return
    }

    challenged = true
    void respond()
  })
  const result = await child.WaitAsync()

  if (!accepted || result.code !== 0 || !output) throw new Error('Reset was interrupted')

  return output
}
