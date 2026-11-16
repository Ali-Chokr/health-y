import { useState } from 'react'
import { Form } from 'react-router'
import { useI18n } from '@/i18n/context'
import type { MessageKey } from '@/i18n/messages'
import type { Prescription } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { DOSE_MOMENTS, EXTRA_DOSE_TIMES, OTHER_MEDICATION, UNITS, splitDoseTimes, type DoseMoment } from './prescriptions'

type PrescriptionFormProps = {
  medications: { id: string; name: string }[]
  today: string
  invalid?: string[]
  /** Editing an existing prescription. */
  prescription?: Prescription
  submitting?: boolean
}

/** Add/edit form. Works without JavaScript (fixed number of time fields). */
export function PrescriptionForm({ medications, today, invalid = [], prescription, submitting }: PrescriptionFormProps) {
  const { t } = useI18n()
  const wrong = new Set(invalid)
  const err = (field: string) => (wrong.has(field) ? t('common.error.invalid') : null)
  const initialChoice = prescription ? (prescription.medication_id ?? OTHER_MEDICATION) : ''
  const [choice, setChoice] = useState(initialChoice)

  return (
    <Form method="post" className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="intent" value={prescription ? 'update' : 'create'} />

      <Field label={t('me.form.medication')} htmlFor="medication_id" error={err('medication_id')}>
        <Select id="medication_id" name="medication_id" value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">{t('me.form.chooseMedication')}</option>
          {medications.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
          <option value={OTHER_MEDICATION}>{t('me.form.otherMedication')}</option>
        </Select>
      </Field>
      <Field
        label={t('me.form.medicationName')}
        htmlFor="medication_name"
        hint={t('me.form.medicationNameHint')}
        error={err('medication_name')}
        optional={choice !== OTHER_MEDICATION}
      >
        <Input
          id="medication_name"
          name="medication_name"
          maxLength={100}
          defaultValue={prescription && !prescription.medication_id ? prescription.medication_name : ''}
          aria-invalid={wrong.has('medication_name')}
        />
      </Field>

      <Field label={t('me.form.dosage')} htmlFor="dosage" error={err('dosage')}>
        <Input id="dosage" name="dosage" required maxLength={50} defaultValue={prescription?.dosage} aria-invalid={wrong.has('dosage')} />
      </Field>
      <Field label={t('me.form.unit')} htmlFor="unit">
        <Select id="unit" name="unit" defaultValue={prescription?.unit ?? 'mg'}>
          {UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {t(`me.unit.${unit}` as MessageKey)}
            </option>
          ))}
        </Select>
      </Field>

      <DoseTimes initial={prescription?.dose_times ?? null} invalid={wrong.has('dose_times')} />

      <Field label={t('me.form.startDate')} htmlFor="start_date" error={err('start_date')}>
        <Input id="start_date" name="start_date" type="date" required defaultValue={prescription?.start_date ?? today} />
      </Field>
      <Field label={t('me.form.endDate')} htmlFor="end_date" optional error={err('end_date')}>
        <Input id="end_date" name="end_date" type="date" defaultValue={prescription?.end_date ?? ''} />
      </Field>
      <Field label={t('me.form.supplyEndDate')} htmlFor="supply_end_date" optional hint={t('me.form.supplyEndDateHint')}>
        <Input id="supply_end_date" name="supply_end_date" type="date" defaultValue={prescription?.supply_end_date ?? ''} />
      </Field>
      <Field label={t('me.form.frequency')} htmlFor="frequency" optional>
        <Input id="frequency" name="frequency" maxLength={100} placeholder={t('me.form.frequencyPlaceholder')} defaultValue={prescription?.frequency} />
      </Field>
      <Field label={t('me.form.notes')} htmlFor="notes" optional className="sm:col-span-2">
        <Textarea id="notes" name="notes" rows={2} maxLength={500} defaultValue={prescription?.notes ?? ''} />
      </Field>

      <div className="sm:col-span-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </Form>
  )
}

/**
 * Morning, noon, evening and bedtime checkboxes, each with a time that can be changed, and up to
 * two other times. Works without JavaScript. With it, changing a time ticks its moment, and a line
 * below sums up the reminders.
 */
function DoseTimes({ initial, invalid }: { initial: string[] | null; invalid: boolean }) {
  const { t, tp } = useI18n()
  const [state, setState] = useState(() => {
    const { moments, extra } = splitDoseTimes(initial ?? [DOSE_MOMENTS[0].time])
    return {
      ticked: Object.fromEntries(DOSE_MOMENTS.map((m) => [m.id, moments[m.id] !== undefined])) as Record<DoseMoment, boolean>,
      times: Object.fromEntries(DOSE_MOMENTS.map((m) => [m.id, moments[m.id] ?? m.time])) as Record<DoseMoment, string>,
      extra: Array.from({ length: Math.max(EXTRA_DOSE_TIMES, extra.length) }, (_, i) => extra[i] ?? ''),
    }
  })
  // Decided once, so the section doesn't fold up while someone is clearing a time.
  const [extraOpen] = useState(() => state.extra.some(Boolean))

  const setMoment = (id: DoseMoment, change: { ticked?: boolean; time?: string }) =>
    setState((s) => ({
      ...s,
      ticked: { ...s.ticked, [id]: change.ticked ?? s.ticked[id] },
      times: { ...s.times, [id]: change.time ?? s.times[id] },
    }))
  const setExtra = (index: number, value: string) => setState((s) => ({ ...s, extra: s.extra.map((v, i) => (i === index ? value : v)) }))

  const chosen = [
    ...new Set([...DOSE_MOMENTS.filter((m) => state.ticked[m.id]).map((m) => state.times[m.id] || m.time), ...state.extra.filter(Boolean)]),
  ].sort()

  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="text-sm font-medium">{t('me.form.doseTimes')}</legend>
      <p className="text-xs text-ink-3">{t('me.form.doseTimesHint')}</p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {DOSE_MOMENTS.map((m) => {
          const label = t(`me.form.moment.${m.id}` as MessageKey)
          return (
            <div key={m.id} className="space-y-2 rounded-lg border border-line p-3 has-checked:border-accent has-checked:bg-accent-soft/40">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  name="moment"
                  value={m.id}
                  checked={state.ticked[m.id]}
                  onChange={(e) => setMoment(m.id, { ticked: e.target.checked })}
                  className="h-4 w-4 accent-accent"
                />
                {label}
              </label>
              <Input
                type="time"
                name={`time_${m.id}`}
                value={state.times[m.id]}
                onChange={(e) => setMoment(m.id, { time: e.target.value, ticked: true })}
                aria-label={t('me.form.momentTime', { moment: label })}
                className="w-full"
              />
            </div>
          )
        })}
      </div>

      <details open={extraOpen} className="text-sm">
        <summary className="cursor-pointer text-accent-strong">{t('me.form.otherTimes')}</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {state.extra.map((value, i) => (
            <Input
              key={i}
              type="time"
              name="dose_times"
              value={value}
              onChange={(e) => setExtra(i, e.target.value)}
              aria-label={t('me.form.otherTime', { n: i + 1 })}
              className="w-32"
            />
          ))}
        </div>
      </details>

      <p className={`text-sm ${invalid || chosen.length === 0 ? 'font-medium text-error' : 'text-ink-2'}`}>
        {chosen.length === 0 ? t('me.form.doseTimesNone') : tp('me.form.doseSummary', chosen.length, { times: chosen.join(', ') })}
      </p>
    </fieldset>
  )
}
