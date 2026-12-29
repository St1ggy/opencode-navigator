/** @jsxImportSource @opentui/solid */
import { type BoxRenderable, RGBA } from '@opentui/core'
import { testRender } from '@opentui/solid'
import { expect, test } from 'bun:test'
import { createSignal } from 'solid-js'

import { quotaColors } from '../src/features/provider-limits/ui/quota-colors'
import { QuotaWindowGroup } from '../src/features/provider-limits/ui/quota-window-group'
import { QuotaWindowRow } from '../src/features/provider-limits/ui/quota-window-row'
import { SectionBoundary } from '../src/pages/session-sidebar/ui/section-boundary'
import { IconProvider, subtleLineColor } from '../src/shared/ui'

import type { QuotaWindow } from '../src/entities/provider-limit'
import type { TuiPluginApi } from '@opencode-ai/plugin/tui'

const window: QuotaWindow = {
  id: 'quota',
  scope: 'account',
  label: 'Secondary',
  unit: '%',
  used: 29,
  durationMinutes: 10_080,
  resetsAt: 1_800_000_000,
}
const darkTheme = { text: '#ffffff', textMuted: '#aaaaaa', backgroundPanel: '#111111', borderSubtle: '#555555' }
const api = { theme: { current: darkTheme } } as unknown as TuiPluginApi

function tint(base: RGBA, hex: string, alpha: number) {
  const layer = RGBA.fromHex(hex)
  const mix = (a: number, b: number) => a * (1 - alpha) + b * alpha

  return RGBA.fromValues(mix(base.r, layer.r), mix(base.g, layer.g), mix(base.b, layer.b))
}

// Astral Nerd Font icons occupy one cell but two UTF-16 code units.
function frameLines(frame: string) {
  return frame.replaceAll(/[\u{10000}-\u{10FFFF}]/gu, '?').split('\n')
}

test.each(['nerd', 'text'] as const)(
  'quota overlays the remaining period in one line in either order (%s)',
  async (style) => {
    const time = 1_800_000_000_000
    const reset = time / 1000 + 8100
    const [now, setNow] = createSignal(time)
    const [remaining, setRemaining] = createSignal(74)
    const h = await testRender(
      () => (
        <IconProvider style={() => style}>
          <box width={34}>
            <QuotaWindowRow
              api={api}
              now={now()}
              window={{
                id: 'synthetic',
                label: 'Quota',
                unit: '%',
                remaining: remaining(),
                durationMinutes: 10_000 / 60,
                resetsAt: reset,
              }}
            />
          </box>
        </IconProvider>
      ),
      { width: 40, height: 8 },
    )

    try {
      for (const [amount, color] of [
        [90, darkTheme.textMuted],
        [74, quotaColors.yellow],
        [60, quotaColors.orange],
        [40, quotaColors.red],
      ] as const) {
        setRemaining(amount)
        await h.flush()
        const lines = frameLines(h.captureCharFrame())
        const row = lines.findIndex((line) => line.includes(`${amount}%`))
        const buffer = h.renderer.currentRenderBuffer
        const track = subtleLineColor(darkTheme.backgroundPanel, darkTheme.borderSubtle)
        const blue = tint(track, quotaColors.blue, 0.55)
        const q = Math.round((amount * 34) / 100)

        for (let x = 0; x < 34; x++) {
          const offset = ((row - 1) * buffer.width + x) * 4
          const actual = buffer.withBuffers(({ fg }) => new RGBA(fg.slice(offset, offset + 4)))
          const base = x < 28 ? blue : track

          expect(actual.equals(x < q ? tint(base, color, 0.65) : base)).toBe(true)
        }
        expect(lines[row]).toContain(`Quota ${amount}%`)
        expect(lines[row]).toContain('Time 81%')
        for (const [x, hex] of [
          [0, color],
          [lines[row].indexOf('Time') - 2, quotaColors.blue],
        ] as const) {
          const offset = (row * buffer.width + x) * 4

          expect(buffer.withBuffers(({ fg }) => new RGBA(fg.slice(offset, offset + 4))).equals(RGBA.fromHex(hex))).toBe(
            true,
          )
        }
        expect(lines[row + 1]).toContain('Reset in 2h 15m')
        expect(lines[row - 1].trimEnd()).toMatch(style === 'nerd' ? /^\u{E0B6}█+\u{E0B4}$/u : /^[#-]+$/u)
      }
      setNow(reset * 1000)
      await h.flush()
      expect(h.captureCharFrame()).toContain('Reset due; refresh to verify')
      expect(h.captureCharFrame()).not.toContain('Critical usage pace')
    } finally {
      h.renderer.destroy()
    }
  },
)

async function harness(style: 'nerd' | 'text' = 'nerd', windows: readonly QuotaWindow[] = [window], themeApi = api) {
  const [width, setWidth] = createSignal(34)
  const [currentWindows, setWindows] = createSignal(windows)
  const setup = await testRender(
    () => (
      <IconProvider style={() => style}>
        <box width={width()} paddingLeft={3} paddingRight={2} marginLeft={7} id="sidebar">
          <SectionBoundary api={themeApi} divided>
            <QuotaWindowGroup api={themeApi} windows={currentWindows()} />
          </SectionBoundary>
          <text id="following-section">Following section</text>
        </box>
      </IconProvider>
    ),
    { width: 80, height: 22 },
  )

  await setup.flush()

  const rows = () => setup.renderer.root.findDescendantById('sidebar')!.getChildren()[0].getChildren()[0].getChildren()

  return { ...setup, setWidth, setWindows, rows }
}

test.each(['nerd', 'text'] as const)(
  'quota refresh preserves measured rows and following content (%s)',
  async (style) => {
    const windows = [window, { ...window, id: 'second', used: 74 }]
    const h = await harness(style, windows)

    try {
      const rows = h.rows()
      const frame = h.captureCharFrame()
      const following = h.renderer.root.findDescendantById('following-section')!
      const followingY = following.y

      expect(rows).toHaveLength(2)
      expect(rows[0].width).toBe(29)
      for (let refresh = 0; refresh < 3; refresh++) {
        h.setWindows(windows.map((item) => ({ ...item })))
        expect(h.rows()[0].num).toBe(rows[0].num)
        expect(h.rows()[1].num).toBe(rows[1].num)
        await h.flush()
        expect(h.captureCharFrame()).toBe(frame)
        expect(following.y).toBe(followingY)
      }
      h.setWindows([
        { ...windows[1], used: 75 },
        { ...window, remaining: 50, used: 50 },
      ])
      expect(h.rows()[0].num).toBe(rows[1].num)
      expect(h.rows()[1].num).toBe(rows[0].num)
      await h.flush()
      expect(h.captureCharFrame()).toContain('25%')
      expect(h.captureCharFrame()).toContain('50%')
      h.setWidth(26)
      await h.flush()
      await h.flush()
      expect(h.rows()[0].num).toBe(rows[1].num)
      expect(h.rows()[0].width).toBe(21)
      expect(h.captureCharFrame()).toContain('25%')
      h.setWindows([{ ...window, id: 'replacement' }])
      await h.flush()
      expect(h.rows()).toHaveLength(1)
      expect(h.rows()[0].num).not.toBe(rows[0].num)
      expect(h.rows()[0].num).not.toBe(rows[1].num)
      h.setWindows([])
      await h.flush()
      expect(h.rows()).toHaveLength(0)
    } finally {
      h.renderer.destroy()
    }
  },
)

test.each(['nerd', 'text'] as const)(
  'quota bar and labeled legend fill the padded sidebar width (%s)',
  async (style) => {
    const h = await harness(style)

    try {
      const sidebar = h.renderer.root.findDescendantById('sidebar') as BoxRenderable
      const lines = frameLines(h.captureCharFrame())
      const row = lines.findIndex((line) => line.includes('71%'))
      const left = sidebar.screenX + 3
      const right = sidebar.screenX + sidebar.width - 2

      expect(lines[row].slice(left, right)).toContain('71%')
      expect(Bun.stringWidth(lines[row].trimEnd())).toBe(right)
      expect(lines[row].slice(left, right)).toContain('Quota 71%')
      expect(lines[row - 1].slice(left, right)).toMatch(style === 'nerd' ? /^\u{E0B6}█+\u{E0B4}$/u : /^[#-]+$/u)
      expect(lines[row].slice(left, right)).toEndWith('Time Unknown')
      expect(lines[row].slice(left, right)).not.toContain('Secondary')
      expect(h.captureCharFrame()).not.toMatch(/[│|]/)
      expect(lines[row - 1].slice(right).trim()).toBe('')
      expect(lines[row]).not.toContain('Account')
      expect(lines[row]).not.toContain('1w')
      const offset = (row * h.renderer.currentRenderBuffer.width + lines[row].indexOf('71%')) * 4

      expect(
        h.renderer.currentRenderBuffer
          .withBuffers(({ fg }) => new RGBA(fg.slice(offset, offset + 4)))
          .equals(RGBA.fromHex('#ffffff')),
      ).toBe(true)
      const muted = ((row - 1) * h.renderer.currentRenderBuffer.width + left) * 4

      expect(
        h.renderer.currentRenderBuffer
          .withBuffers(({ fg }) => new RGBA(fg.slice(muted, muted + 4)))
          .equals(tint(subtleLineColor('#111111', '#555555'), '#aaaaaa', 0.65)),
      ).toBe(true)
    } finally {
      h.renderer.destroy()
    }
  },
)

test('quota lines recompute their scale on shrink and growth without painting outside the content area', async () => {
  const h = await harness()

  try {
    for (const width of [26, 46]) {
      h.setWidth(width)
      await h.flush()
      // Width-dependent text follows the parent layout pass.
      await h.flush()
      const lines = frameLines(h.captureCharFrame())
      const row = lines.findIndex((line) => line.includes('71%'))
      const right = 7 + width - 2

      expect(lines[row]).toContain('Quota 71%')
      expect(lines[row].slice(right).trim()).toBe('')
      expect(lines[width === 26 ? row + 1 : row]).toContain('Time Unknown')
      expect(lines[row + 1].slice(right).trim()).toBe('')
      expect(Bun.stringWidth(lines[row - 1].trimEnd())).toBe(right)
    }
  } finally {
    h.renderer.destroy()
  }
})

test.each(['nerd', 'text'] as const)(
  'unfilled scales share the quieter divider tone and track theme changes (%s)',
  async (style) => {
    const [theme, setTheme] = createSignal(darkTheme)
    const themeApi = {
      theme: {
        get current() {
          return theme()
        },
      },
    } as unknown as TuiPluginApi
    const h = await harness(style, [window], themeApi)

    try {
      for (const palette of [
        darkTheme,
        { text: '#111111', textMuted: '#666666', backgroundPanel: '#fafafa', borderSubtle: '#dddddd' },
      ]) {
        setTheme(palette)
        await h.flush()
        const lines = frameLines(h.captureCharFrame())
        const details = lines.findIndex((line) => line.includes('71%'))
        const unfilled = lines[details - 1].lastIndexOf(style === 'nerd' ? '█' : '-')
        const filled = lines[details - 1].indexOf(style === 'nerd' ? '█' : '#')
        const divider = lines.findIndex((line, row) => row > details + 1 && line.includes('─'))
        const buffer = h.renderer.currentRenderBuffer
        const color = (row: number, column: number) => {
          const offset = (row * buffer.width + column) * 4

          return buffer.withBuffers(({ fg }) => new RGBA(fg.slice(offset, offset + 4)))
        }

        expect(unfilled).toBeGreaterThan(filled)
        expect(divider).toBeGreaterThan(details)
        expect(color(details - 1, unfilled).equals(color(divider, lines[divider].indexOf('─')))).toBe(true)
        expect(color(details - 1, unfilled).equals(RGBA.fromHex(palette.textMuted))).toBe(false)
        expect(
          color(details - 1, filled).equals(
            tint(subtleLineColor(palette.backgroundPanel, palette.borderSubtle), palette.textMuted, 0.65),
          ),
        ).toBe(true)
        expect(color(details, lines[details].indexOf('71%')).equals(RGBA.fromHex(palette.text))).toBe(true)
      }
    } finally {
      h.renderer.destroy()
    }
  },
)

test('reset text is clipped at the padded sidebar edge even when the terminal is wider', async () => {
  const h = await harness()

  try {
    h.setWidth(26)
    await h.flush()
    const lines = frameLines(h.captureCharFrame())
    const row = lines.findIndex((line) => line.includes('71%'))

    expect(lines[row].slice(7 + 26 - 2).trim()).toBe('')
    expect(lines[row].trimEnd()).toEndWith('71%')
    expect(lines[row + 2].slice(7 + 26 - 2).trim()).toBe('')
  } finally {
    h.renderer.destroy()
  }
})

test.each(['nerd', 'text'] as const)(
  'quota windows keep one blank gap without a vertical guide or gutter (%s)',
  async (style) => {
    const h = await harness(style, [window, { ...window, id: 'second', used: 74 }])

    try {
      const lines = frameLines(h.captureCharFrame())
      const first = lines.findIndex((line) => line.includes('71%'))
      const second = lines.findIndex((line) => line.includes('26%'))

      expect(second).toBe(first + 4)
      expect(lines[first + 2].trim()).toBe('')
      expect(h.captureCharFrame()).not.toMatch(/[│|]/)
      const sidebar = h.renderer.root.findDescendantById('sidebar') as BoxRenderable
      const left = sidebar.screenX + 3

      expect(lines[first - 1][left]).toBe(style === 'nerd' ? '\u{E0B6}' : '#')
      expect(lines[second - 1][left]).toBe(style === 'nerd' ? '\u{E0B6}' : '#')
    } finally {
      h.renderer.destroy()
    }
  },
)

test('unknown scales and long native measurements stay inside extremely narrow content', async () => {
  const h = await harness('text', [{ ...window, used: undefined, remaining: 1234, unit: 'provider-native calls' }])

  try {
    expect(h.captureCharFrame()).toContain('Scale unknown')
    h.setWidth(16)
    await h.flush()
    const sidebar = h.renderer.root.findDescendantById('sidebar') as BoxRenderable
    const right = sidebar.screenX + sidebar.width - 2
    const lines = frameLines(h.captureCharFrame())

    for (const line of lines) expect(line.slice(right).trim()).toBe('')
    expect(lines[1]).toContain('1234')
    expect(lines[0].trimEnd()).not.toContain('Resets')
  } finally {
    h.renderer.destroy()
  }
})
