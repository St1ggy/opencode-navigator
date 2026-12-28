import type { BugReportDraft } from './bug-report-draft'

export const BUG_REPORT_REPOSITORY = 'St1ggy/opencode-navigator'
export const BUG_REPORT_BASE = `https://github.com/${BUG_REPORT_REPOSITORY}/issues`

export function bugReportBrowserTarget(
  draft: BugReportDraft,
  encode: (text: string) => string = encodeURIComponent,
  accepts = (url: string) => url.length <= 7000,
) {
  const base = `${BUG_REPORT_BASE}/new?template=bug_report.yml`
  const titled = `${base}&title=${encode(draft.title)}`
  const full = `${titled}&report=${encode(draft.body)}`
  const copyTitle = !accepts(titled)
  const needsCopy = copyTitle || !accepts(full)
  const short = copyTitle ? base : titled
  const url = needsCopy ? short : full

  return { url, needsCopy, copyText: copyTitle ? `${draft.title}\n\n${draft.body}` : draft.body }
}
