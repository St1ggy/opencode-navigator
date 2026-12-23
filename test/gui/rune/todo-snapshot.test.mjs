import { expect, test } from 'bun:test'

import { readRuneTodoSnapshot } from '../../../src/app/gui-rune/todo-snapshot'

const sessionPath = '/api/session/synthetic'
const newest = `${sessionPath}/message?limit=100&order=desc`
const older = `${sessionPath}/message?limit=100&cursor=older%2Bpage`
const ready = (json) => ({ status: 'ready', generation: 1, json })

function todo(id, content, status = 'completed') {
  return {
    id,
    type: 'assistant',
    content: [
      { type: 'tool', name: 'todowrite', state: { status, input: { todos: [{ content, status: 'pending' }] } } },
    ],
  }
}

test('Rune searches before the exact revert boundary, across public message cursors', () => {
  const resources = {
    [sessionPath]: ready({ data: { id: 'synthetic', revert: { messageID: 'boundary' } } }),
    [newest]: ready({ data: [todo('reverted', 'Hidden task')], cursor: { next: 'older+page' } }),
    [older]: ready({
      data: [
        { id: 'boundary', type: 'user' },
        todo('error', 'Failed task', 'error'),
        todo('valid', 'Last completed list'),
      ],
      cursor: {},
    }),
  }
  const read = (path) => resources[path]

  expect(readRuneTodoSnapshot(read, sessionPath, 1)).toEqual({ status: 'more' })
  expect(readRuneTodoSnapshot(read, sessionPath, 2)).toEqual({
    status: 'ready',
    todos: [{ content: 'Last completed list', status: 'pending' }],
  })
})

test('Rune does not show tasks if the staged boundary is missing from the entire snapshot', () => {
  const resources = {
    [sessionPath]: ready({ data: { id: 'synthetic', revert: { messageID: 'missing' } } }),
    [newest]: ready({ data: [todo('hidden', 'Unknown visibility')], cursor: {} }),
  }

  expect(readRuneTodoSnapshot((path) => resources[path], sessionPath, 2)).toEqual({ status: 'error' })
})
