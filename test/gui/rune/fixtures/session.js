/* eslint-disable unicorn/prefer-module -- Rune loads CommonJS in its sandbox. */

/**
 * @param {string} id
 * @param {string} name
 * @param {Record<string, unknown>} state
 * @param {number} created
 */
function message(id, name, state, created) {
  return {
    id,
    type: 'assistant',
    agent: 'build',
    model: { providerID: 'synthetic', id: 'synthetic' },
    time: { created, completed: created + 1 },
    content: [
      {
        type: 'tool',
        id: `call_${id}`,
        name,
        time: { created, ran: created, completed: created + 1 },
        state,
      },
    ],
  }
}

/**
 * @param {Array<{ content: string, status: 'pending' | 'in_progress' | 'completed' | 'cancelled' }>} todos
 */
function todo(todos) {
  return {
    status: 'completed',
    input: { todos },
    content: [{ type: 'text', text: 'Synthetic Todo result' }],
  }
}

/**
 * @param {string} code
 * @param {string} response
 */
function result(code, response) {
  return {
    status: 'completed',
    input: { code, example: 'Synthetic Execute parameter' },
    content: [{ type: 'text', text: response }],
  }
}

/**
 * @param {string} id
 * @param {string} text
 * @param {number} created
 */
function prompt(id, text, created) {
  return { id, type: 'user', time: { created }, text }
}

function monitoringTranscript() {
  const now = Date.now()
  const completed = message(
    'msg_fixture_todo_latest',
    'todowrite',
    todo([
      { content: 'Synthetic completed task', status: 'completed' },
      { content: 'Synthetic in-progress task', status: 'in_progress' },
      { content: 'Synthetic not started task', status: 'pending' },
      { content: 'Synthetic cancelled task', status: 'cancelled' },
    ]),
    now - 3000,
  )
  const reply = {
    id: 'msg_fixture_timeline_reply',
    type: 'assistant',
    agent: 'build',
    model: { providerID: 'synthetic', id: 'synthetic' },
    time: { created: now - 2000, completed: now - 1999 },
    content: [
      {
        type: 'text',
        text: Array.from({ length: 28 }, (_, index) => `Synthetic final response paragraph ${index + 1}.`).join('\n\n'),
      },
    ],
  }

  return [
    prompt('msg_fixture_timeline_first', 'Synthetic first prompt', now - 8000),
    message(
      'msg_fixture_todo_first',
      'todowrite',
      todo([{ content: 'Synthetic pending task', status: 'pending' }]),
      now - 7000,
    ),
    message(
      'msg_fixture_execute_old',
      'execute',
      result('tools.archive.get({})', 'Synthetic archived result'),
      now - 6000,
    ),
    message(
      'msg_fixture_execute_error',
      'execute',
      {
        status: 'error',
        input: { code: 'tools[dynamicName]({})' },
        error: { type: 'unknown', message: 'Synthetic Execute failure\n'.repeat(60) },
      },
      now - 5000,
    ),
    message(
      'msg_fixture_execute_latest',
      'execute',
      result(
        `tools.lookup({}); tools.catalog.list({});\n// ${'wide '.repeat(64)}\n${'// Synthetic input\n'.repeat(60)}`,
        'Synthetic Execute response\n'.repeat(60),
      ),
      now - 4000,
    ),
    completed,
    prompt('msg_fixture_timeline_last', 'Synthetic last prompt', now - 2500),
    reply,
  ]
}

/**
 * @param {ServerService} server
 * @param {string} serverKey
 * @param {{ id: string, title: string, location: { directory: string } }} seed
 */
async function seedMonitoringSession(server, serverKey, seed) {
  const response = await server.RequestAsync(
    'POST',
    '/api/experimental/session/import',
    {
      info: { ...seed, id: 'ses_fixture_rune_todo' },
      location: seed.location,
      messages: monitoringTranscript(),
    },
    { server: serverKey },
  )

  if (!response.ok || response.json?.data?.id !== 'ses_fixture_rune_todo')
    throw new Error(`Could not import the synthetic session history: ${response.status}`)

  const history = await server.RequestAsync(
    'GET',
    '/api/session/ses_fixture_rune_todo/message?limit=100&order=desc',
    undefined,
    { server: serverKey },
  )

  if (
    !history.ok ||
    history.json?.data?.[0]?.id !== 'msg_fixture_timeline_reply' ||
    history.json?.data?.[2]?.content?.[0]?.state?.input?.todos?.[0]?.content !== 'Synthetic completed task'
  )
    throw new Error(`Synthetic Todo snapshot was not preserved: ${JSON.stringify(history.json)}`)

  return response.json.data
}

module.exports = { seedMonitoringSession }
