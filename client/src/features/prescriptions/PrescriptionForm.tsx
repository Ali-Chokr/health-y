import { useState } from 'react'
import { Form } from 'react-router'
import { useI18n } from '@/i18n/context'
import type { MessageKey } from '@/i18n/messages'
import type { Prescription } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { MAX_DOSE_TIMES, OTHER_MEDICATION, UNITS, shortTime } from './prescriptions'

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
  const times = prescription?.dose_times.map(shortTime) ?? ['08:00']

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

      <fieldset className="space-y-1.5 sm:col-span-2">
        <legend className="text-sm font-medium">{t('me.form.doseTimes')}</legend>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: MAX_DOSE_TIMES }, (_, i) => (
            <Input
              key={i}
              type="time"
              name="dose_times"
              defaultValue={times[i] ?? ''}
              required={i === 0}
              aria-label={`${t('me.form.doseTimes')} ${i + 1}`}
              className="w-32"
            />
          ))}
        </div>
        <p className={`text-xs ${wrong.has('dose_times') ? 'font-medium text-error' : 'text-ink-3'}`}>
          {wrong.has('dose_times') ? t('common.error.invalid') : t('me.form.doseTimesHint')}
        </p>
      </fieldset>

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
