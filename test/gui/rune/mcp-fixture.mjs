import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

// A synthetic local stdio MCP. No tools, external network requests or model work.
const lines = createInterface({ input: process.stdin })

for await (const line of lines) {
  const { id, method, params } = JSON.parse(line)

  if (id === undefined) continue

  if (method === 'initialize') await delay(1200)

  const result =
    method === 'initialize'
      ? {
          protocolVersion: params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'fixture', version: '1' },
        }
      : { tools: [] }

  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`)
}
