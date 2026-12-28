import { For, Show } from 'solid-js'

import { isIconChoiceId } from '../../lib/icon-choices'
import { native as icons, paths } from '../../lib/icon-choices/desktop'

import type { IconChoiceId } from '../../lib/icon-choices'
import type { IconName, Ui } from '@opencode/plugin/gui'

const native: Partial<Record<IconChoiceId, IconName>> = icons

export function GuiIcon(props: { ui: Pick<Ui, 'Icon'>; id: string }) {
  const Icon = props.ui.Icon
  const id = () => (isIconChoiceId(props.id) ? props.id : 'bolt')

  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-flex',
        width: '18px',
        height: '18px',
        'flex-shrink': '0',
        'align-items': 'center',
        'justify-content': 'center',
      }}
    >
      <Show
        when={native[id()]}
        fallback={
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 26"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <For each={paths[id()] ?? paths.bolt}>{(path) => <path d={path} />}</For>
          </svg>
        }
      >
        {(name) => <Icon name={name()} size="small" />}
      </Show>
    </span>
  )
}
