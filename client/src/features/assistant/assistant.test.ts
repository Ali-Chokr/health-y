// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Specialty } from '@/features/directory/directory'
import { detectEmergency } from './emergency'
import { keywordSuggestions } from './keywords'
import { sanitizeRequest } from './sanitize'
import { suggestCare, type ClaudeClient } from './assistant.server'

const specialty = (code: string, name_fr: string, name_en: string, synonyms: string[] = [], requires_referral = false): Specialty => ({
  code,
  kind: 'profession',
  name_fr,
  name_en,
  description_fr: '',
  description_en: '',
  synonyms,
  requires_referral,
  popular_rank: null,
})

const SPECIALTIES = [
  specialty('physiotherapy', 'Physiothérapie', 'Physiotherapy', ['physio']),
  specialty('dentistry', 'Dentiste', 'Dentist', ['dentiste']),
  specialty('walk_in', 'Consultation sans rendez-vous', 'Walk-in clinic', ['sans rendez-vous']),
  specialty('psychology', 'Psychologue', 'Psychologist', ['psy']),
  specialty('xray', 'Radiographie', 'X-ray', ['radio'], true),
]

/** A fake Claude client returning a fixed parsed answer (or throwing). */
function fakeClient(answer: unknown, stopReason = 'end_turn') {
  const parse = vi.fn(async () => ({ stop_reason: stopReason, parsed_output: answer }))
  return { client: { beta: { messages: { parse } } } as unknown as ClaudeClient, parse }
}

afterEach(() => vi.restoreAllMocks())

describe('emergency detection (before any AI call)', () => {
  it.each([
    ["J'ai une douleur à la poitrine depuis une heure", 'emergency'],
    ["Mon père n'arrive pas à respirer", 'emergency'],
    ["J'arrive plus à respirer", 'emergency'],
    ['Elle étouffe', 'emergency'],
    ['my mom has slurred speech and face drooping', 'emergency'],
    ['Je pense au suicide', 'crisis'],
    ['I want to end my life', 'crisis'],
    ['Mon enfant a avalé des médicaments', 'poison'],
  ])('flags %j as %s', (text, kind) => {
    expect(detectEmergency(text)).toContain(kind)
  })

  it.each(["J'ai mal au genou après le soccer", 'toothache since yesterday', 'Je cherche un physio pour mon dos', 'brebis'])(
    'does not flag %j',
    (text) => {
      expect(detectEmergency(text)).toEqual([])
    },
  )
})

describe('identifiers are removed before the text leaves the server', () => {
  it('strips emails, phone numbers, health card numbers and postal codes', () => {
    const clean = sanitizeRequest('Je suis Pat (pat@example.com, 514-555-0123), carte TREM 1234 5678, H2T 1S6. Mal au dos.')
    expect(clean).not.toMatch(/pat@example\.com|514-555-0123|1234 5678|H2T 1S6/)
    expect(clean).toContain('Mal au dos.')
  })

  it('caps the length', () => {
    expect(sanitizeRequest('a'.repeat(2000)).length).toBeLessThanOrEqual(600)
  })
})

describe('keyword suggestions (no AI)', () => {
  it('maps everyday words to kinds of care', () => {
    expect(keywordSuggestions("Je me suis fait une entorse à la cheville", SPECIALTIES)[0]).toBe('physiotherapy')
    expect(keywordSuggestions('I have a toothache', SPECIALTIES)[0]).toBe('dentistry')
    expect(keywordSuggestions('beaucoup de stress et d’anxiété', SPECIALTIES)[0]).toBe('psychology')
  })
})

describe('suggestCare', () => {
  it('never calls the AI when emergency signs are found', async () => {
    const { client, parse } = fakeClient(null)
    const result = await suggestCare({ text: 'Douleur thoracique intense', locale: 'fr', specialties: SPECIALTIES }, { client })
    expect(result).toEqual({ kind: 'emergency', signs: ['emergency'] })
    expect(parse).not.toHaveBeenCalled()
  })

  it("uses Claude's choice, keeps only known codes and sends a sanitized request", async () => {
    const { client, parse } = fakeClient({
      urgency: 'routine',
      specialty_codes: ['physiotherapy', 'made_up', 'physiotherapy', 'xray'],
      explanation: 'Un physiothérapeute peut évaluer votre genou.',
      follow_up: null,
    })
    const result = await suggestCare({ text: 'Mal au genou, appelez-moi au 514-555-0123', locale: 'fr', specialties: SPECIALTIES }, { client })
    expect(result).toEqual({
      kind: 'suggestions',
      urgency: 'routine',
      codes: ['physiotherapy', 'xray'],
      explanation: 'Un physiothérapeute peut évaluer votre genou.',
      followUp: null,
      source: 'ai',
    })
    const request = (parse.mock.calls[0] as unknown[])[0] as {
      messages: { content: string }[]
      output_config: { effort: string }
      system: { text: string; cache_control?: unknown }[]
      cache_control?: unknown
    }
    expect(request.messages[0]!.content).not.toContain('514-555-0123')
    expect(request.output_config.effort).toBe('low')
    // Only the shared instructions are cached; the person's text never is.
    expect(request.system.at(-1)!.cache_control).toEqual({ type: 'ephemeral' })
    expect(request.cache_control).toBeUndefined()
  })

  it('sends the same instructions and schema whatever the order of the catalogue, so they can be cached', async () => {
    const first = fakeClient({ urgency: 'routine', specialty_codes: [], explanation: '', follow_up: null })
    const second = fakeClient({ urgency: 'routine', specialty_codes: [], explanation: '', follow_up: null })
    await suggestCare({ text: 'mal au dos', locale: 'fr', specialties: SPECIALTIES }, { client: first.client })
    await suggestCare({ text: 'back pain', locale: 'en', specialties: [...SPECIALTIES].reverse() }, { client: second.client })
    type Sent = { system: unknown; output_config: { format: { schema: unknown } } }
    const sent = (parse: typeof first.parse) => (parse.mock.calls[0] as unknown[])[0] as Sent
    expect(sent(second.parse).system).toEqual(sent(first.parse).system)
    expect(sent(second.parse).output_config.format.schema).toEqual(sent(first.parse).output_config.format.schema)
  })

  it('shows emergency help when Claude judges it urgent', async () => {
    const { client } = fakeClient({ urgency: 'emergency', specialty_codes: [], explanation: '', follow_up: null })
    expect(await suggestCare({ text: 'mon bébé est tout mou', locale: 'fr', specialties: SPECIALTIES }, { client })).toEqual({
      kind: 'emergency',
      signs: ['emergency'],
    })
  })

  it('falls back to keywords when Claude refuses, errors, or there is no API key', async () => {
    const refusal = fakeClient(null, 'refusal')
    const refused = await suggestCare({ text: 'mal aux dents', locale: 'fr', specialties: SPECIALTIES }, { client: refusal.client })
    expect(refused).toMatchObject({ kind: 'suggestions', source: 'keywords', codes: ['dentistry'] })

    const broken = { beta: { messages: { parse: vi.fn(async () => Promise.reject(new Error('network down'))) } } } as unknown as ClaudeClient
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const errored = await suggestCare({ text: 'mal aux dents', locale: 'fr', specialties: SPECIALTIES }, { client: broken })
    expect(errored).toMatchObject({ source: 'keywords', codes: ['dentistry'] })

    const offline = await suggestCare({ text: 'physio pour mon dos', locale: 'fr', specialties: SPECIALTIES }, { client: null })
    expect(offline).toMatchObject({ source: 'keywords', codes: ['physiotherapy'] })
  })
})
