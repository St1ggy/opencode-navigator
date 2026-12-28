import { once } from 'node:events'
import { createServer } from 'node:http'

export async function startSyntheticModel() {
  let requests = 0
  const server = createServer((request, response) => {
    request.resume()

    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
      response.writeHead(404).end()

      return
    }

    requests++
    const first = requests === 1
    const timer = setTimeout(
      () => {
        const status = first ? 429 : 400
        const message = first ? 'Synthetic Subagent retry' : 'Synthetic Subagent refused'

        response.writeHead(status, {
          'content-type': 'application/json',
          ...(first && { 'retry-after': '5' }),
        })
        response.end(JSON.stringify({ error: { message, type: 'synthetic_error' } }))
      },
      first ? 3000 : 1500,
    )

    response.on('close', () => clearTimeout(timer))
  })

  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()

  return {
    url: `http://127.0.0.1:${port}/v1`,
    requests: () => requests,
    close: () => server.close(),
  }
}
