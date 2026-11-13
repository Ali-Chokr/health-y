import { z } from 'zod'

/** Shared by the form (browser) and the action (server). */
export const UNITS = ['mg', 'g', 'mcg', 'IU', 'ml', 'tablet', 'capsule'] as const

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || undefined)
    .optional()

export const prescriptionInput = z
  .object({
    medication_id: z.uuid(),
    dosage: z.string().trim().min(1).max(50),
    unit: z.enum(UNITS),
    frequency: z.string().trim().min(1).max(100),
    frequency_per_day: z.coerce.number().int().min(1).max(12),
    start_date: z.iso.date(),
    end_date: z.union([z.iso.date(), z.literal('').transform(() => undefined)]).optional(),
    notes: optionalText(500),
  })
  .refine((v) => !v.end_date || v.end_date >= v.start_date, { path: ['end_date'] })

export type PrescriptionInput = z.infer<typeof prescriptionInput>
