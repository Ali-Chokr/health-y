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

/** FormData → plain object for prescriptionInput (several `dose_times` fields, empty ones dropped). */
export function prescriptionFormValues(form: FormData) {
  return {
    ...Object.fromEntries(form),
    dose_times: form.getAll('dose_times').filter((value): value is string => typeof value === 'string' && value !== ''),
  }
}

/** The fields that failed validation, for highlighting. */
export function invalidFields(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((issue) => String(issue.path[0])))]
}

/** '08:00:00' → '08:00' */
export const shortTime = (value: string) => value.slice(0, 5)
