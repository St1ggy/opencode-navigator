import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:https'
import { join } from 'node:path'

// Generate a fresh test authority inside the isolated container. Only the
// Desktop fixture receives its certificate; never change the system trust store.
export async function addressTls(profile, env) {
  const cwd = await mkdtemp(join(profile, 'tls-'))
  const ca = join(cwd, 'ca.pem')
  const issue = (name, extensions) =>
    execFileSync(
      '/usr/bin/openssl',
      [
        'req',
        '-new',
        '-x509',
        '-newkey',
        'ec',
        '-pkeyopt',
        'ec_paramgen_curve:prime256v1',
        '-nodes',
        '-days',
        '1',
        '-subj',
        `/CN=${name}`,
        '-keyout',
        `${name}.key`,
        '-out',
        `${name}.pem`,
        ...extensions,
      ],
      { cwd, stdio: 'pipe' },
    )

  issue('ca', ['-addext', 'basicConstraints=critical,CA:TRUE'])
  issue('server', [
    '-CA',
    ca,
    '-CAkey',
    'ca.key',
    '-addext',
    'basicConstraints=critical,CA:FALSE',
    '-addext',
    'subjectAltName=IP:127.0.0.1,IP:::1',
    '-addext',
    'extendedKeyUsage=serverAuth',
  ])
  const key = await readFile(join(cwd, 'server.key'))
  const cert = await readFile(join(cwd, 'server.pem'))

  await Promise.all(['ca.key', 'server.key'].map((file) => rm(join(cwd, file))))

  if (env) {
    await writeFile(
      join(cwd, 'roots.pem'),
      Buffer.concat([await readFile('/etc/ssl/certs/ca-certificates.crt'), await readFile(ca)]),
    )
    env.SSL_CERT_FILE = join(cwd, 'roots.pem')
  }

  return { key, cert }
}

export async function untrustedAddress(profile) {
  const server = createServer(await addressTls(profile))
  let failures = 0
  let requests = 0

  server.on('tlsClientError', () => failures++)
  server.on('request', (_request, response) => {
    requests++
    response.writeHead(403).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')

  return {
    url: `https://127.0.0.1:${server.address().port}`,
    close: () => server.close(),
    verify() {
      assert.ok(failures > 0, 'Expected a failed TLS handshake')
      assert.equal(requests, 0, 'Desktop sent HTTP data to an untrusted server')
    },
  }
}
