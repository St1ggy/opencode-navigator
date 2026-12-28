import type { BugReportDraft } from '../../model/bug-report-draft'

export function renderRuneReport(
  ui: UiLibrary,
  view: {
    title: Editor
    body: Editor
    preview?: BugReportDraft
    busy: boolean
    ready: boolean
    locked: boolean
    status: string
    back(): void
    browse(): void
    copyLink(): void
    review(): void
    send(): void
    retry(): void
  },
) {
  const { preview, busy, locked } = view
  const action = view.ready ? 'Review report' : 'Check GitHub CLI'
  const next = view.ready ? view.review : view.retry

  return ui.frame(
    {
      w: 'full',
      h: 'full',
      gap: 10,
      pad: 12,
      keys: preview ? ['Escape'] : undefined,
      onKey: preview ? view.back : undefined,
    },
    [
      ui.text('Public Bug issue · St1ggy/opencode-navigator', { weight: 'semibold' }),
      ui.text('Remove any private information before sharing. Only the title and report below will be sent.', {
        wrap: true,
      }),
      ui.col(
        { w: 'full', grow: 1, minH: 0, scrollY: true, gap: 8 },
        preview
          ? [ui.text(preview.title, { weight: 'semibold', wrap: true }), ui.text(preview.body, { wrap: true })]
          : [
              ui.field({
                key: 'report-title',
                editor: view.title,
                label: 'Issue title',
                placeholder: 'Issue title',
                w: 'full',
                disabled: busy || locked,
              }),
              ui.field({
                key: 'report-body',
                editor: view.body,
                label: 'Report',
                multiline: true,
                w: 'full',
                disabled: busy || locked,
              }),
            ],
      ),
      ui.text(view.status, { wrap: true }),
      ui.row({ gap: 6, justify: 'end', wrap: true }, [
        ui.button({ key: 'report-back', text: preview ? 'Back' : 'Close', disabled: busy, onPress: view.back }),
        preview
          ? null
          : ui.button({
              key: 'report-link',
              text: 'Copy link',
              help: 'Copy GitHub link including the draft when it fits',
              disabled: busy,
              onPress: view.copyLink,
            }),
        preview
          ? null
          : ui.button({
              key: 'report-browser',
              text: locked ? 'View on GitHub' : 'Open in browser',
              help: locked ? undefined : 'Multiline or long drafts are copied for you to paste into the form.',
              disabled: busy,
              onPress: view.browse,
            }),
        locked
          ? null
          : ui.button({
              key: preview ? 'report-send' : 'report-review',
              text: preview ? 'Send public report' : action,
              disabled: busy,
              onPress: preview ? view.send : next,
            }),
      ]),
    ],
  )
}
