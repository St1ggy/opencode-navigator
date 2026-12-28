export const SEARCH_GROUPS = ['Skills', 'Subagents', 'MCP', 'Actions'] as const
export type SearchGroup = (typeof SEARCH_GROUPS)[number]

export type SearchEntry = {
  id: string
  title: string
  description: string
  keywords?: string
  disabled?: string
  information?: { title: string; body: string }
}

export function selectedSearchResult<Result extends SearchEntry>(
  rows: readonly Result[],
  id?: string,
): Result | undefined {
  return rows.find((item) => item.id === id) ?? rows[0]
}

function fuzzyScore(needle: string, value: string) {
  const text = value.toLocaleLowerCase()
  const position = text.indexOf(needle)

  if (text === needle) return 2000

  if (position === 0) return 1500

  if (position !== -1) return 1000 - position

  let cursor = 0
  let gaps = 0

  for (const char of needle) {
    const index = text.indexOf(char, cursor)

    if (index === -1) return -1

    gaps += index - cursor
    cursor = index + char.length
  }

  return Math.max(0, 500 - gaps)
}

export function searchResults<Result extends SearchEntry & { group: SearchGroup }>(
  candidates: readonly Result[],
  query: string,
): Result[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const scored = candidates.flatMap((item, index) => {
    let score = 0

    for (const term of terms) {
      const title = fuzzyScore(term, item.title)
      const detail = fuzzyScore(term, `${item.description} ${item.keywords ?? ''}`)

      if (title < 0 && detail < 0) return []

      score += Math.max(title >= 0 ? title : -Infinity, detail >= 0 ? detail - 250 : -Infinity)
    }

    return [{ item, score, index }]
  })

  scored.sort(
    (a, b) =>
      SEARCH_GROUPS.indexOf(a.item.group) - SEARCH_GROUPS.indexOf(b.item.group) ||
      b.score - a.score ||
      a.index - b.index,
  )

  return scored.map(({ item }) => item)
}
