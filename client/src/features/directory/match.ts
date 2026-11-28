import type { Specialty } from './directory'

/** Lowercase, no accents, no punctuation, single spaces: "Échographie!" → "echographie". */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

type Searchable = Pick<Specialty, 'code' | 'name_fr' | 'name_en' | 'synonyms'>

/**
 * Finds the kinds of care a free-text query refers to, best first.
 * "physio" → physiotherapy, "prise de sang" → blood_test, "dentist near me" → dentistry.
 */
export function matchSpecialties(query: string, specialties: readonly Searchable[]): { code: string; score: number }[] {
  const q = normalize(query)
  if (q.length < 2) return []
  const padded = ` ${q} `

  const results: { code: string; score: number }[] = []
  for (const specialty of specialties) {
    let best = 0
    for (const term of [specialty.name_fr, specialty.name_en, ...specialty.synonyms].map(normalize)) {
      if (!term) continue
      if (term === q) best = Math.max(best, 100)
      // The query mentions the term as whole words: longer terms are more specific.
      else if (padded.includes(` ${term} `)) best = Math.max(best, 50 + term.length)
      // The person is still typing: "physi" → "physiotherapie".
      else if (q.length >= 3 && term.startsWith(q)) best = Math.max(best, 30 + q.length)
    }
    if (best > 0) results.push({ code: specialty.code, score: best })
  }
  return results.sort((a, b) => b.score - a.score)
}

export function bestSpecialty(query: string, specialties: readonly Searchable[]): string | undefined {
  return matchSpecialties(query, specialties)[0]?.code
}
