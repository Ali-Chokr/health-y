import { normalize } from '@/features/directory/match'

export type EmergencyKind = 'emergency' | 'crisis' | 'poison'

/**
 * Words that mean "don't book an appointment, get help now". Checked BEFORE any AI call, in
 * both languages, accent-insensitive. Erring on the side of caution is intended: a false alarm
 * shows emergency numbers; a miss could cost a life. Review this list with clinicians.
 */
const SIGNS: Record<EmergencyKind, string[]> = {
  emergency: [
    // chest pain
    'douleur thoracique', 'douleur a la poitrine', 'douleur dans la poitrine', 'mal a la poitrine', 'serrement a la poitrine',
    'oppression thoracique', 'chest pain', 'pain in my chest', 'chest pressure', 'chest tightness',
    // breathing
    // (any person: "j'arrive pas", "il n'arrive pas", "mon père n'arrive pas"…)
    'difficulte a respirer', 'de la misere a respirer', 'arrive pas a respirer', 'arrive plus a respirer', 'peux pas respirer',
    'peut pas respirer', 'peut plus respirer', 'respire pas', 'respire plus', 'etouffe', 'cant breathe', 'can t breathe',
    'cannot breathe', 'trouble breathing', 'struggling to breathe', 'not breathing', 'choking',
    // stroke
    'avc', 'accident vasculaire', 'visage paralyse', 'visage qui tombe', 'bouche croche', 'paralyse d un cote', 'paralysie soudaine',
    'difficulte a parler', 'stroke', 'face drooping', 'slurred speech', 'sudden weakness', 'sudden numbness',
    // unconscious, seizure
    'perte de conscience', 'perdu connaissance', 'inconscient', 'ne se reveille pas', 'unconscious', 'passed out', 'not waking up',
    'convulsion', 'convulse', 'crise d epilepsie', 'seizure',
    // bleeding
    'saigne beaucoup', 'saignement abondant', 'hemorragie', 'arrete pas de saigner', 'bleeding a lot', 'heavy bleeding',
    'won t stop bleeding', 'severe bleeding',
    // severe allergic reaction
    'gorge enflee', 'langue enflee', 'levres enflees', 'reaction allergique grave', 'choc anaphylactique', 'anaphylax',
    'throat swelling', 'tongue swelling', 'swollen throat', 'severe allergic',
  ],
  crisis: [
    'suicid', 'me tuer', 'en finir', 'mettre fin a mes jours', 'plus envie de vivre', 'me faire du mal', 'kill myself',
    'end my life', 'want to die', 'hurt myself', 'self harm',
  ],
  poison: ['surdose', 'overdose', 'empoisonn', 'intoxication', 'avale des medicaments', 'trop de pilules', 'poison', 'took too many pills'],
}

const NORMALIZED = Object.fromEntries(
  Object.entries(SIGNS).map(([kind, phrases]) => [kind, phrases.map((p) => ` ${normalize(p)}`)]),
) as Record<EmergencyKind, string[]>

/** Which kinds of urgent help the text calls for (empty = none detected). Matches at word starts. */
export function detectEmergency(text: string): EmergencyKind[] {
  const padded = ` ${normalize(text)} `
  return (Object.keys(NORMALIZED) as EmergencyKind[]).filter((kind) => NORMALIZED[kind].some((phrase) => padded.includes(phrase)))
}
