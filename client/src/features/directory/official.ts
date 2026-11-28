/**
 * Official Quebec services the app links to instead of rebuilding them.
 * Check every address and number before launch.
 */
export const OFFICIAL_LINKS = {
  rvsq: 'https://rvsq.gouv.qc.ca/',
  clicSante: 'https://clicsante.ca/',
} as const

export const EMERGENCY_NUMBERS = {
  emergency: '911',
  /** Info-Santé (option 1, nurse) and Info-Social (option 2, psychosocial). */
  infoSante: '811',
  /** Canada's Suicide Crisis Helpline: call or text. */
  suicideCrisis: '988',
  /** Quebec suicide prevention line. */
  suicideQuebec: '1 866 APPELLE (277-3553)',
  poisonCentre: '1 800 463-5060',
} as const

/** Care types for which Rendez-vous santé Québec / Clic Santé are relevant. */
export const RVSQ_SERVICES = new Set(['family_medicine', 'walk_in'])
export const CLIC_SANTE_SERVICES = new Set(['vaccination', 'blood_test'])
