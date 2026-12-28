import { createOnboardingSteps } from '../../model/onboarding-content'

const steps = createOnboardingSteps({ nativeTodo: false, lsp: false, permissionMode: false, desktop: true })

function content(index: number) {
  const step = steps[index]

  if (!step)
    return {
      title: 'Choose your sidebar sections',
      summary:
        'Open Sections to choose visibility and order for Global or an available Worktree. Changes are saved only with Save.',
      features: [],
    }

  if (index === 3)
    return {
      ...step,
      summary: 'Keep frequent commands in the sidebar and use host settings for permissions.',
      features: step.features.map((feature) =>
        feature.title === 'Quick Actions'
          ? {
              ...feature,
              description:
                'Choose the order and visibility of actions such as Rename and Fork. Unavailable commands explain why.',
            }
          : feature,
      ),
    }

  const replacements: Record<string, string> = {
    'Skill confirmation':
      'Review the source before activation resumes the session. Trust only local paths you control.',
    'Flexible layout': 'Choose section visibility and order, then expand sections in the sidebar.',
    'About and changelog': 'Browse release notes or draft a public Bug report for GitHub CLI or your browser.',
  }

  return {
    ...step,
    features: step.features.map((feature) => ({
      ...feature,
      description: replacements[feature.title] ?? feature.description,
    })),
  }
}

export function renderRuneGuide(
  ui: UiLibrary,
  index: number,
  move: (index: number) => void,
  sections: () => void,
  close: () => void,
) {
  const step = content(index)
  const last = index === steps.length

  return ui.col({ w: 'full', h: 'full', pad: 12, gap: 10 }, [
    ui.text(`Navigator guide · ${index + 1} of ${steps.length + 1}`, { role: 'status', color: 'text-weak' }),
    ui.text(step.title, { weight: 'semibold', wrap: true }),
    ui.col({ key: `guide-page-${index}`, w: 'full', grow: 1, minH: 0, scrollY: true, gap: 10 }, [
      ui.text(step.summary, { wrap: true }),
      ...step.features.map((feature) =>
        ui.col({ gap: 3, w: 'full' }, [
          ui.text(feature.title, { weight: 'semibold', wrap: true }),
          ui.text(feature.description, { wrap: true }),
        ]),
      ),
      last ? ui.button({ key: 'guide-sections', text: 'Choose sections', onPress: sections }) : null,
    ]),
    ui.row({ justify: 'end', gap: 6 }, [
      ui.button({ key: 'guide-close', text: 'Close guide', onPress: close }),
      ui.button({ key: 'guide-back', text: 'Back', disabled: index === 0, onPress: () => move(index - 1) }),
      ui.button({ key: 'guide-next', text: last ? 'Finish' : 'Next', onPress: last ? close : () => move(index + 1) }),
    ]),
  ])
}
