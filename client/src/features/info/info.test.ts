import { describe, expect, it } from 'vitest'
import { filterByQuery } from './info.server'

const topics = [
  { title: 'Douleur au genou', summary: 'Blessures et usure.' },
  { title: "Fièvre chez l'enfant", summary: 'Souvent un virus.' },
]
const medications = [{ name: 'Atorvastatine', description: 'Statine pour le cholestérol.' }]

describe('info hub search', () => {
  it('matches titles and summaries without accents, all words required', () => {
    expect(filterByQuery(topics, 'fievre')).toEqual([topics[1]])
    expect(filterByQuery(topics, 'genou blessures')).toEqual([topics[0]])
    expect(filterByQuery(topics, 'genou virus')).toEqual([])
  })

  it('searches medication names and descriptions', () => {
    expect(filterByQuery(medications, 'cholesterol')).toEqual(medications)
  })

  it('returns everything for an empty or one-letter query', () => {
    expect(filterByQuery(topics, '')).toEqual(topics)
    expect(filterByQuery(topics, 'a')).toEqual(topics)
  })
})
