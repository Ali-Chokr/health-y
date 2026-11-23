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

type TimeRow = { id: number; value: string }
type TimeRows = { rows: TimeRow[]; nextId: number }

/** Adds an empty field at the end, unless there's one already or the list is full. */
function withTrailing(state: TimeRows): TimeRows {
  if (state.rows.length >= MAX_DOSE_TIMES || state.rows.at(-1)?.value === '') return state
  return { rows: [...state.rows, { id: state.nextId, value: '' }], nextId: state.nextId + 1 }
}

function initialRows(initial: string[] | null): TimeRows {
  const values = initial?.length ? initial.map(shortTime) : ['08:00']
  return withTrailing({ rows: values.map((value, id) => ({ id, value })), nextId: values.length })
}

/**
 * One time field per dose, a "Retirer" button on each, and an empty field at the end to add
 * another time (up to MAX_DOSE_TIMES). That empty field also lets people add a time before
 * JavaScript has loaded. A line below sums up the reminders.
 */
function DoseTimes({ initial, invalid }: { initial: string[] | null; invalid: boolean }) {
  const { t, tp } = useI18n()
  const [{ rows }, setRows] = useState(() => initialRows(initial))
  // The server's "no time" error stands until the person changes a time.
  const [edited, setEdited] = useState(false)

  // Filling the empty field at the end keeps it in place (and focused) and adds a new empty one.
  const change = (id: number, value: string) => {
    setEdited(true)
    setRows((s) => withTrailing({ ...s, rows: s.rows.map((row) => (row.id === id ? { ...row, value } : row)) }))
  }
  const remove = (id: number) => {
    setEdited(true)
    setRows((s) => withTrailing({ ...s, rows: s.rows.filter((row) => row.id !== id) }))
  }

  const filled = rows.filter((row) => row.value !== '')
  const chosen = [...new Set(filled.map((row) => row.value))].sort()
  const showError = chosen.length === 0 || (invalid && !edited)

  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="text-sm font-medium">{t('me.form.doseTimes')}</legend>
      <p className="text-xs text-ink-3">{t('me.form.doseTimesHint')}</p>
      <ul className="space-y-2">
        {rows.map((row, index) => {
          const isNew = index === rows.length - 1 && row.value === ''
          return (
            <li key={row.id} className="flex flex-wrap items-center gap-2">
              <Input
                id={`dose-time-${row.id}`}
                type="time"
                name="dose_times"
                value={row.value}
                onChange={(e) => change(row.id, e.target.value)}
                aria-label={isNew ? undefined : t('me.form.doseTime', { n: index + 1 })}
                className="w-36"
              />
              {isNew ? (
                <label htmlFor={`dose-time-${row.id}`} className="text-sm text-ink-3">
                  {t('me.form.addTime')}
                </label>
              ) : (
                filled.length > 1 && (
                  <Button variant="ghost" size="sm" onClick={() => remove(row.id)} aria-label={t('me.form.removeTime', { time: row.value || index + 1 })}>
                    {t('me.form.remove')}
                  </Button>
                )
              )}
            </li>
          )
        })}
      </ul>
      <p className={`text-sm ${showError ? 'font-medium text-error' : 'text-ink-2'}`}>
        {showError ? t('me.form.doseTimesNone') : tp('me.form.doseSummary', chosen.length, { times: chosen.join(', ') })}
      </p>
    </fieldset>
  )
}
