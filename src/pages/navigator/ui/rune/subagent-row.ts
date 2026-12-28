import { formatSubagentDuration } from '../../../../entities/subagent/snapshot'

import type { SubagentViewItem } from '../../../../entities/subagent/snapshot'

export type RuneSubagentItem = SubagentViewItem & { statusUnknown: boolean }

function activityLabel(item: RuneSubagentItem, now: number) {
  if (item.statusUnknown) return 'Status unavailable'

  const { status } = item

  if (status.type === 'retry') {
    const remaining = status.next > now ? ` in ${formatSubagentDuration(now, status.next)}` : ' due'

    return `Retry ${status.attempt}${remaining} · ${status.message}`
  }

  if (status.type === 'busy') return 'Running'

  const { run, outcome } = item
  const result = run?.outcome ?? outcome?.outcome
  const message = run?.errorMessage ?? outcome?.errorMessage

  switch (result) {
    case 'error': {
      return message ? `Failed · ${message}` : 'Failed'
    }

    case 'cancelled': {
      return message ? `Cancelled · ${message}` : 'Cancelled'
    }

    case 'finished': {
      return 'Finished'
    }

    case undefined: {
      return 'Idle · run history not observed'
    }
  }
}

export function describeRuneSubagent(item: RuneSubagentItem, now: number) {
  const description = activityLabel(item, now)
  const { run } = item

  if (!run) return description

  const duration = formatSubagentDuration(run.startedAt, run.finishedAt ?? now)

  return `${description} · ${run.startedBeforeObservation ? 'Observed for ' : ''}${duration}`
}

export function renderRuneSubagentRow(ui: UiLibrary, item: RuneSubagentItem, now: number, open: (id: string) => void) {
  const { id, title } = item.session
  const description = describeRuneSubagent(item, now)

  return ui.settingsRow(
    { id, title, description },
    ui.iconButton({
      key: `open-${id}`,
      icon: 'arrow-right',
      label: `Open ${title}`,
      help: description,
      onPress: () => open(id),
    }),
  )
}
