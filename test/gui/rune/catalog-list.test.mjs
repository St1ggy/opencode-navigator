import { expect, mock, test } from 'bun:test'

import { createRuneCatalogLists } from '../../../src/pages/navigator/rune'

test('catalog expansion is per section and resets on query, effective limit, and route changes', () => {
  const changed = mock()
  const lists = createRuneCatalogLists(changed)
  const rows = ['one', 'two', 'three']
  const view = lists.scope({ mcp: 1, skills: 2 })
  const first = view('mcp', rows, '')

  expect(first.rows).toEqual(['one'])
  expect(first.hidden).toBe(2)
  first.toggle()
  expect(view('mcp', rows, '').rows).toEqual(rows)
  expect(view('skills', rows, '').rows).toEqual(['one', 'two'])
  expect(view('mcp', rows, 'three').rows).toEqual(['one'])

  view('mcp', rows, '').toggle()
  expect(lists.scope({ mcp: 2 })('mcp', rows, '').rows).toEqual(['one', 'two'])
  view('mcp', rows, '').toggle()
  lists.reset()
  expect(view('mcp', rows, '').rows).toEqual(['one'])
  expect(changed).toHaveBeenCalledTimes(3)
})
