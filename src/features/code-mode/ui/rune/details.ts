import {
  executeDuration,
  executePayloadAction,
  executePayloadContent,
  executeReferenceLabel,
  executeReferenceView,
} from '../../activity'

import type { ExecutePayload, ExecuteRun } from '../../activity'

export type RuneExecuteDetails = {
  tab: ExecutePayload
  raw: boolean
  setTab(value: ExecutePayload): void
  toggleRaw(): void
  close(): void
}

export function renderRuneExecuteDetails(ui: UiLibrary, run: ExecuteRun, details: RuneExecuteDetails) {
  const refs = executeReferenceLabel(run.input)
  const { caption } = executeReferenceView(refs)
  const data = run[details.tab]
  const duration = executeDuration(run, Date.now())
  const content = executePayloadContent(details.tab, data, details.raw)
  const canExpand =
    executePayloadContent(details.tab, data, false).text !== executePayloadContent(details.tab, data, true).text
  const changePresentation = canExpand
    ? ui.button({
        key: 'execute-full-payload',
        text: executePayloadAction(details.tab, details.raw),
        onPress: details.toggleRaw,
      })
    : null
  const payload = ui.col(
    {
      key: `${run.id}:${details.tab}:${details.raw}`,
      scrollY: true,
      scrollX: true,
      minH: 0,
      grow: 1,
      fill: 'surface-1',
      pad: 10,
    },
    [
      content.available
        ? ui.text(content.text, {
            mono: Boolean(content.language),
            selectable: true,
            wrap: !content.language,
          })
        : ui.text('Not exposed by this host.', { color: 'text-weak' }),
    ],
  )

  return ui.col({ gap: 8, pad: 12, h: 'full', w: 'full' }, [
    ui.text(refs.title, { weight: 'semibold', color: 'text-strong', maxLines: 3 }),
    ui.text(`${run.status} · ${duration} · ${caption}`, { color: 'text-weak' }),
    ui.text('Nested MCP calls and payloads are not exposed by this host.', { color: 'text-weak' }),
    ui.segmented({
      key: 'execute-payload-tabs',
      value: details.tab,
      label: 'Execute payload',
      items: [
        { id: 'input', icon: 'code', label: 'Code' },
        { id: 'output', icon: 'list', label: 'Response' },
        { id: 'error', icon: 'info', label: 'Error' },
      ],
      onChange: ({ value }) => {
        if (value === 'input' || value === 'output' || value === 'error') details.setTab(value)
      },
    }),
    payload,
    ui.row({ gap: 8, align: 'center', justify: 'end' }, [
      changePresentation,
      ui.button({ key: 'execute-close', text: 'Close', label: 'Close Execute details', onPress: details.close }),
    ]),
  ])
}
