import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, renameSync, unlinkSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { createServer as secureServer } from 'node:https'
import { join } from 'node:path'

function startupMarker(url) {
  if (url.pathname === '/api/mcp') return 'hold-mcp'

  if (url.pathname === '/api/skill') return 'hold-history'

  if (url.pathname === '/api/session' && url.searchParams.get('parentID') === 'ses_fixture_remote_compact')
    return 'hold-subagents'

  if (
    url.pathname === '/api/session/ses_fixture_remote_compact/message' &&
    url.searchParams.get('limit') === '100' &&
    url.searchParams.get('order') === 'desc'
  )
    return 'hold-history'
}

// Keep the isolated server in charge of authentication, routing, events and
// model selection. Stop compaction before inference and substitute synthetic usage.
export async function workspaceServer(address, directory, { ipv6, tls } = {}) {
  const upstream = new URL(address)

  assert.equal(upstream.hostname, '127.0.0.1')
  assert.equal(upstream.protocol, 'http:')
  const options = (req) => ({
    hostname: upstream.hostname,
    port: upstream.port,
    method: req.method,
    path: req.url,
    headers: { ...req.headers, host: upstream.host },
  })
  let compactRequests = 0
  const mutations = []
  const server = tls ? secureServer(tls) : createServer()

  server.on('request', (req, res) => {
    const url = new URL(req.url, upstream)

    if (req.method === 'POST' && url.pathname.startsWith('/api/experimental/mcp/')) {
      assert.equal(url.searchParams.get('location[directory]'), directory)
      mutations.push(url.pathname.slice('/api/experimental/mcp/'.length))
    }

    if (url.pathname.endsWith('/compact')) {
      assert.equal(req.method, 'POST')
      assert.equal(url.pathname, '/api/session/ses_fixture_remote_compact/compact')
      compactRequests++
      req.resume()
      res
        .writeHead(409, { 'content-type': 'application/json' })
        .end(JSON.stringify({ message: 'Synthetic compact conflict' }))

      return
    }

    const outgoing = request(options(req), (reply) => {
      const marker = startupMarker(url)
      const gate = marker && join(directory, marker)
      const release = () => {
        if (url.pathname === '/api/config' && existsSync(join(directory, 'enabled-todo'))) {
          reply.resume()
          const data = [
            { type: 'document', path: join(directory, 'opencode.json'), info: { experimental: { todo: true } } },
          ]

          res
            .writeHead(200, { 'content-type': 'application/json' })
            .end(JSON.stringify({ location: { directory }, data }))

          return
        }

        if (url.pathname === '/api/config' && existsSync(join(directory, 'failed-todo-config'))) {
          reply.resume()
          res
            .writeHead(400, { 'content-type': 'application/json' })
            .end(JSON.stringify({ message: 'Configuration unavailable' }))

          return
        }

        const catalog = url.pathname === '/api/skill' ? 'skills' : marker?.slice(5)

        if (catalog && existsSync(join(directory, `empty-${catalog}`))) {
          reply.resume()
          res
            .writeHead(200, { 'content-type': 'application/json' })
            .end(JSON.stringify({ location: { directory }, data: [] }))

          return
        }

        if (url.pathname === '/api/mcp' && existsSync(join(directory, 'foreign-mcp'))) {
          reply.resume()
          res.writeHead(200, { 'content-type': 'application/json' }).end(
            JSON.stringify({
              location: { directory: '/other' },
              data: [{ name: 'foreign-server', status: { status: 'connected' } }],
            }),
          )

          return
        }

        if (url.pathname === '/api/skill' && existsSync(join(directory, 'fail-skills'))) {
          reply.resume()
          res
            .writeHead(400, { 'content-type': 'application/json' })
            .end(JSON.stringify({ message: 'Skills unavailable' }))

          return
        }

        if (url.pathname === '/api/skill' && existsSync(join(directory, 'foreign-skills'))) {
          reply.resume()
          res.writeHead(200, { 'content-type': 'application/json' }).end(
            JSON.stringify({
              location: { directory: '/other' },
              data: [{ id: 'foreign', name: 'foreign-skill', path: '/other/SKILL.md' }],
            }),
          )

          return
        }

        const history = marker === 'hold-history' && url.pathname.endsWith('/message')

        if (history && existsSync(join(directory, 'loaded-history'))) {
          reply.resume()
          const content = [
            {
              type: 'tool',
              id: 'todo',
              name: 'todowrite',
              state: { status: 'completed', input: { todos: [{ content: 'History checkpoint', status: 'pending' }] } },
            },
            {
              type: 'tool',
              id: 'execute',
              name: 'execute',
              time: { created: 1 },
              state: { status: 'completed', input: { code: 'return example.read()' } },
            },
          ]

          res.writeHead(200, { 'content-type': 'application/json' }).end(
            JSON.stringify({
              data: [{ id: 'checkpoint', type: 'assistant', content }],
            }),
          )

          return
        }

        const transient = join(directory, 'retry-history')
        const recovering = join(directory, 'recover-history')
        const retry = history && existsSync(transient)

        if (retry || (history && existsSync(join(directory, 'fail-history')))) {
          if (retry) renameSync(transient, recovering)

          reply.resume()
          res
            .writeHead(retry ? 503 : 400, { 'content-type': 'application/json' })
            .end(JSON.stringify({ message: 'History unavailable' }))

          return
        }

        if (history && reply.statusCode === 200 && existsSync(recovering)) unlinkSync(recovering)

        res.writeHead(reply.statusCode, reply.headers)
        reply.pipe(res)
      }

      if (gate && existsSync(gate)) {
        const hold = setInterval(() => {
          if (existsSync(gate)) return

          clearInterval(hold)
          release()
        }, 50)

        res.on('close', () => clearInterval(hold))

        return
      }

      if (
        req.method !== 'GET' ||
        url.pathname !== '/api/experimental/usage/limits' ||
        reply.statusCode !== 200 ||
        !existsSync(join(directory, 'fixture-usage'))
      ) {
        release()

        return
      }

      assert.equal(url.searchParams.get('location[directory]'), directory)
      let payload = ''

      reply.setEncoding('utf8')
      reply.on('data', (chunk) => {
        payload += chunk
      })
      reply.on('end', () => {
        const { location, data } = JSON.parse(payload)

        assert.equal(location.directory, directory)
        assert.equal(data, null)
        const resetsAt = Date.now() + 3_600_000
        const meter = (percent) => ({ percent, limited: false, resetsAt })
        const usage = {
          workspace: { id: 'synthetic-selected-workspace', usageURL: 'https://fixture.invalid/usage' },
          go: { rolling: meter(27), weekly: meter(39), monthly: meter(52) },
          budgets: [
            {
              id: 'synthetic-budget',
              limit: 100,
              spent: 37,
              scope: 'combined',
              per: 'set',
              coverage: 'all',
              shared: true,
              models: [],
              vendors: [],
              picked: false,
              resetsAt,
            },
          ],
        }

        if (existsSync(join(directory, 'fixture-foreign'))) location.directory = '/foreign'

        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ location, data: usage }))
      })
    })

    outgoing.on('error', () => res.destroy())
    res.on('close', () => outgoing.destroy())
    req.pipe(outgoing)
  })

  server.on('upgrade', (req, socket, head) => {
    const outgoing = request(options(req))

    outgoing.on('upgrade', (response, peer, bytes) => {
      const headers = response.rawHeaders

      socket.write('HTTP/1.1 101 Switching Protocols\r\n')
      for (let index = 0; index < headers.length; index += 2)
        socket.write(`${headers[index]}: ${headers[index + 1]}\r\n`)
      socket.write('\r\n')
      socket.write(bytes)
      peer.write(head)
      peer.on('error', () => socket.destroy())
      socket.on('close', () => peer.destroy())
      peer.pipe(socket).pipe(peer)
    })
    socket.on('error', () => outgoing.destroy())
    outgoing.on('response', () => socket.destroy())
    outgoing.on('error', () => socket.destroy())
    outgoing.end()
  })
  server.listen(0, ipv6 ? '::1' : '127.0.0.1')
  await once(server, 'listening')

  return {
    url: `${tls ? 'https' : 'http'}://${ipv6 ? '[::1]' : '127.0.0.1'}:${server.address().port}`,
    close: () => server.close(),
    compactRequests: () => compactRequests,
    mutations: () => [...mutations],
  }
}
