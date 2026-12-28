export { renderRuneSkillRow } from './ui/rune/row'

export type RuneSkill = {
  id: string
  name: string
  description?: string
  path?: string
  content?: string
}

export function readRuneSkills(data: unknown): RuneSkill[] | undefined {
  if (!Array.isArray(data)) return undefined

  const skills = data.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'string') return []

    if (!('name' in item) || typeof item.name !== 'string') return []

    const description = 'description' in item ? item.description : undefined
    const path = 'path' in item ? item.path : undefined
    const content = 'content' in item ? item.content : undefined

    return [
      {
        id: item.id,
        name: item.name,
        description: typeof description === 'string' ? description : undefined,
        path: typeof path === 'string' ? path : undefined,
        content: typeof content === 'string' ? content : undefined,
      },
    ]
  })

  return skills.length === data.length ? skills : undefined
}
export { buildSkillGroupedView } from './model/grouping'
