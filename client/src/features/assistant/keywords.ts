import type { Specialty } from '@/features/directory/directory'
import { matchSpecialties, normalize } from '@/features/directory/match'

/** Everyday words → kinds of care, for when the AI isn't available. Accent-free, both languages. */
const HINTS: Record<string, string[]> = {
  physiotherapy: ['genou', 'dos', 'epaule', 'entorse', 'cheville', 'tendinite', 'sciatique', 'torticolis', 'hanche', 'knee', 'back pain', 'shoulder', 'sprain', 'ankle', 'hip', 'tendon'],
  dentistry: ['dent', 'dents', 'gencive', 'tooth', 'teeth', 'gum', 'toothache'],
  optometry: ['vue', 'yeux', 'oeil', 'lunettes', 'vision', 'eye', 'eyes', 'blurry'],
  psychology: ['anxiete', 'anxieux', 'stress', 'deprime', 'depression', 'panique', 'burnout', 'sommeil', 'anxiety', 'anxious', 'depressed', 'panic', 'insomnia'],
  pediatrics: ['bebe', 'enfant', 'mon fils', 'ma fille', 'nourrisson', 'baby', 'child', 'toddler', 'my son', 'my daughter'],
  walk_in: ['fievre', 'grippe', 'rhume', 'toux', 'mal de gorge', 'otite', 'infection', 'oreille', 'fever', 'flu', 'cold', 'cough', 'sore throat', 'ear'],
  family_medicine: ['suivi', 'bilan', 'examen annuel', 'checkup', 'check up', 'physical', 'renouveler', 'renew'],
  pharmacy: ['medicament', 'pilule', 'pharmacien', 'medication', 'pill', 'pharmacist'],
  blood_test: ['prise de sang', 'analyse', 'requete', 'blood test', 'bloodwork', 'requisition'],
  sexual_health: ['itss', 'its', 'mts', 'contraception', 'pilule du lendemain', 'sti', 'std', 'birth control'],
  vaccination: ['vaccin', 'vaccine', 'shot', 'voyage', 'travel'],
  nutrition: ['diete', 'alimentation', 'poids', 'diabete', 'diet', 'weight', 'diabetes'],
  speech_therapy: ['begaie', 'begaiement', 'parle pas', 'stutter', 'speech delay'],
}

const NORMALIZED_HINTS = Object.entries(HINTS).map(([code, words]) => [code, words.map((w) => ` ${normalize(w)} `)] as const)

/** Up to three kinds of care for a description, from names, synonyms and everyday words. */
export function keywordSuggestions(text: string, specialties: readonly Specialty[], limit = 3): string[] {
  const known = new Set(specialties.map((s) => s.code))
  const scores = new Map<string, number>()
  for (const { code, score } of matchSpecialties(text, specialties)) scores.set(code, score)

  const padded = ` ${normalize(text)} `
  for (const [code, words] of NORMALIZED_HINTS) {
    const hits = words.filter((w) => padded.includes(w)).length
    if (hits && known.has(code)) scores.set(code, Math.max(scores.get(code) ?? 0, 40 + hits * 5))
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([code]) => code)
}
