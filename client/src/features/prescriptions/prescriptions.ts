import { z } from 'zod'

/** Shared by the form (browser) and the actions (server). */
export const UNITS = ['mg', 'g', 'mcg', 'IU', 'ml', 'tablet', 'capsule'] as const
export const MAX_DOSE_TIMES = 6
export const OTHER_MEDICATION = 'other'

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || undefined)
    .optional()

const optionalDate = z.union([z.iso.date(), z.literal('').transform(() => undefined)]).optional()
const doseTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export const prescriptionInput = z
  .object({
    medication_id: z.union([z.uuid(), z.literal(OTHER_MEDICATION), z.literal('')]).optional(),
    medication_name: optionalText(100),
    dosage: z.string().trim().min(1).max(50),
    unit: z.enum(UNITS),
    frequency: optionalText(100),
    dose_times: z
      .array(doseTime)
      .min(1)
      .max(MAX_DOSE_TIMES)
      .transform((times) => [...new Set(times)].sort()),
    start_date: z.iso.date(),
    end_date: optionalDate,
    supply_end_date: optionalDate,
    notes: optionalText(500),
  })
  .refine((v) => (v.medication_id && v.medication_id !== OTHER_MEDICATION) || v.medication_name, { path: ['medication_name'] })
  .refine((v) => !v.end_date || v.end_date >= v.start_date, { path: ['end_date'] })

export type PrescriptionInput = z.infer<typeof prescriptionInput>

/** The moments the form offers as checkboxes, each with an adjustable time. */
export const DOSE_MOMENTS = [
  { id: 'morning', time: '08:00' },
  { id: 'noon', time: '12:00' },
  { id: 'evening', time: '18:00' },
  { id: 'bedtime', time: '22:00' },
] as const
export type DoseMoment = (typeof DOSE_MOMENTS)[number]['id']
/** Times that fit none of the moments (a second morning dose, say). */
export const EXTRA_DOSE_TIMES = MAX_DOSE_TIMES - DOSE_MOMENTS.length

/** Which moment of the day a time ('HH:MM') belongs to. */
export function momentOf(time: string): DoseMoment {
  if (time >= '04:00' && time < '11:00') return 'morning'
  if (time >= '11:00' && time < '15:00') return 'noon'
  if (time >= '15:00' && time < '21:00') return 'evening'
  return 'bedtime'
}

/** Saved times → one per moment, and the rest as extra times. */
export function splitDoseTimes(times: string[]): { moments: Partial<Record<DoseMoment, string>>; extra: string[] } {
  const moments: Partial<Record<DoseMoment, string>> = {}
  const extra: string[] = []
  for (const time of [...times].map(shortTime).sort()) {
    const moment = momentOf(time)
    if (moments[moment] === undefined) moments[moment] = time
    else extra.push(time)
  }
  return { moments, extra }
}

/**
 * FormData → plain object for prescriptionInput. Dose times come from the ticked moments
 * (`moment` + `time_<moment>`, falling back to the moment's usual time) and any extra
 * `dose_times` fields; empty ones are dropped.
 */
export function prescriptionFormValues(form: FormData) {
  const ticked = new Set(form.getAll('moment'))
  const fromMoments = DOSE_MOMENTS.filter((m) => ticked.has(m.id)).map((m) => {
    const time = form.get(`time_${m.id}`)
    return typeof time === 'string' && time !== '' ? time : m.time
  })
  const extra = form.getAll('dose_times').filter((value): value is string => typeof value === 'string' && value !== '')
  return { ...Object.fromEntries(form), dose_times: [...fromMoments, ...extra] }
}

/** The fields that failed validation, for highlighting. */
export function invalidFields(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((issue) => String(issue.path[0])))]
}

/** '08:00:00' → '08:00' */
export const shortTime = (value: string) => value.slice(0, 5)
