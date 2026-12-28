import { expect, test } from 'bun:test'

import { createRuneScrollViews } from '../../../src/shared/ui/rune'

const ui = {
  col: (props, nodes) => ({ props, nodes }),
  frame: (props, nodes) => ({ props, nodes }),
}

test('inactive Rune views keep measured scroll space without hidden text or focus targets', () => {
  const views = createRuneScrollViews()
  const render = (key) => views.render(ui, key, [{ text: `content-${key}`, focusable: true }], true).nodes
  const [code] = render('code')

  code.props.onScroll({ maxX: 120, maxY: 470 })
  const [inactive, response] = render('response')

  expect(inactive.props).toMatchObject({ key: 'code', h: 0, w: 0, disabled: true })
  expect(inactive.nodes).toEqual([{ props: { w: 120, h: 470, shrink: false, role: 'none' }, nodes: [] }])
  expect(response.nodes).toEqual([{ text: 'content-response', focusable: true }])
  code.props.onScroll({ maxX: 0, maxY: 0 })
  expect(render('response').at(0)).toEqual(inactive)
  views.clear()
  response.props.onScroll({ maxY: 200 })
  expect(render('error').map((view) => view.props.key)).toEqual(['error'])
})
