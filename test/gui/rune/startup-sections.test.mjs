import { expect, test } from 'bun:test'

import { createRuneStartupSections } from '../../../src/pages/navigator/rune'
import { loadingBody } from '../../../src/pages/navigator/ui/rune/loading-body'

const order = ['limits', 'todo', 'skills', 'mcp', 'code_mode', 'subagents', 'quick_actions']
const sections = Object.fromEntries(order.map((id) => [id, true]))
const node = (props, parts = []) => ({ props, parts })

test('a late initial Worktree can reveal pending sections, but manual disclosure is final', () => {
  const startup = createRuneStartupSections()
  const expanded = { ...sections, skills: false, mcp: false, subagents: false }
  const provisional = startup.view({ order, sections, expanded }, true, false)

  expect(provisional('skills', true)).toBe(false)
  expect(provisional('todo', false)).toBe(false)
  startup.dismiss('subagents', true)
  const saved = startup.view({ order, sections, expanded: sections }, false, true)

  expect(saved('skills', true)).toBe(true)
  expect(saved('mcp', true)).toBe(true)
  expect(saved('code_mode', true)).toBe(true)
  expect(saved('todo', true)).toBe(false)
  expect(saved('subagents', true)).toBe(false)
  startup.dismiss('mcp', true)
  expect(saved('code_mode', true)).toBe(false)
})

test('only initially expanded sections can wait; refresh, late disclosure and route changes never restart loading', () => {
  const startup = createRuneStartupSections()
  const expanded = { ...sections, skills: false, mcp: false }
  const first = startup.view({ order, sections, expanded }, true)

  expect(first('todo', true)).toBe(true)
  expect(first('skills', true)).toBe(false)
  expect(first('code_mode', true)).toBe(false)
  expect(first('limits', false)).toBe(false)
  const again = startup.view({ order, sections, expanded: { ...sections, todo: false } }, true)

  expect(again('skills', true)).toBe(false)
  expect(again('limits', true)).toBe(false)
  expect(again('code_mode', true)).toBe(false)
  expect(again('subagents', true)).toBe(true)
  expect(startup.view({ order, sections, expanded: sections }, false)('todo', true)).toBe(false)
  startup.finish()
  expect(again('subagents', true)).toBe(false)
  expect(startup.view({ order, sections, expanded: sections }, false)('mcp', true)).toBe(false)
})

test('startup masks use disabled native controls without handlers or synthetic data rows', () => {
  const ui = {
    col: node,
    row: node,
    field: node,
    tabs: node,
    loader: node,
    button: node,
    text: (_, props) => node(props),
  }
  const visit = ({ props, parts }) => {
    expect(props.onPress).toBeUndefined()
    expect(props.onChange).toBeUndefined()

    if (props.items) expect(props.items.every(({ disabled }) => disabled)).toBe(true)

    if (props.editor || props.text) expect(props.disabled).toBe(true)

    for (const child of parts) if (child) visit(child)
  }

  for (const id of ['todo', 'skills', 'subagents', 'mcp', 'code_mode', 'limits']) {
    const filter = ['todo', 'skills', 'subagents', 'mcp'].includes(id)
    const [body] = loadingBody(ui, id, id, filter ? {} : undefined)

    expect(body.props.role).toBe('status')
    expect(Boolean(body.parts[0])).toBe(filter)
    expect(Boolean(body.parts[1])).toBe(['subagents', 'code_mode'].includes(id))
    visit(body)
  }
})
