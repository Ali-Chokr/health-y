import { Form, Link, data, redirect, useNavigation } from 'react-router'
import type { Route } from './+types/PrescriptionEditPage'
import { requireUser, supabaseContext } from '@/features/auth/auth.server'
import {
  deletePrescription,
  endPrescription,
  getPrescription,
  listMedicationChoices,
  updatePrescription,
} from '@/features/prescriptions/prescriptions.server'
import { invalidFields, prescriptionFormValues, prescriptionInput } from '@/features/prescriptions/prescriptions'
import { PrescriptionForm } from '@/features/prescriptions/PrescriptionForm'
import { useI18n } from '@/i18n/context'
import { localeFromMatches } from '@/i18n/meta'
import { createTranslator } from '@/i18n/translator'
import { zonedDateString } from '@/utils/time'
import { Button } from '@/components/ui/Button'
import { Card, SectionTitle } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const [prescription, medications] = await Promise.all([getPrescription(supabase, user.id, params.id), listMedicationChoices(supabase)])
  if (!prescription) throw data(null, { status: 404 })
  return { prescription, medications, today: zonedDateString(new Date()) }
}

export const meta: Route.MetaFunction = ({ data: page, matches }) => {
  const { t } = createTranslator(localeFromMatches(matches))
  return [{ title: `${page?.prescription.medication_name ?? t('me.prescriptions.title')} · ${t('app.name')}` }]
}

export async function action({ request, params, url, context }: Route.ActionArgs) {
  const user = requireUser({ url, context })
  const supabase = context.get(supabaseContext)
  const form = await request.formData()
  const intent = form.get('intent')

  if (intent === 'end') {
    await endPrescription(supabase, user.id, params.id, zonedDateString(new Date()))
    throw redirect('/me/prescriptions')
  }
  if (intent === 'delete') {
    if (form.get('confirm') !== 'yes') return data({ invalid: ['confirm'] }, { status: 400 })
    await deletePrescription(supabase, user.id, params.id)
    throw redirect('/me/prescriptions')
  }

  const parsed = prescriptionInput.safeParse(prescriptionFormValues(form))
  if (!parsed.success) return data({ invalid: invalidFields(parsed.error) }, { status: 400 })
  await updatePrescription(supabase, user.id, params.id, parsed.data)
  throw redirect('/me/prescriptions')
}

export default function PrescriptionEditPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useI18n()
  const navigation = useNavigation()
  const { prescription, medications, today } = loaderData

  return (
    <div className="space-y-6">
      <Link to="/me/prescriptions" className={`${linkClasses} text-sm`}>
        ← {t('me.prescriptions.title')}
      </Link>
      <Card className="space-y-4">
        <SectionTitle>{prescription.medication_name}</SectionTitle>
        <PrescriptionForm
          medications={medications}
          today={today}
          prescription={prescription}
          invalid={actionData?.invalid}
          submitting={navigation.state === 'submitting'}
        />
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4">
        {prescription.is_active && (
          <Form method="post">
            <input type="hidden" name="intent" value="end" />
            <Button type="submit" variant="outline">
              {t('me.prescriptions.endNow')}
            </Button>
          </Form>
        )}
        <Form method="post" className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="intent" value="delete" />
          <Checkbox name="confirm" value="yes" required label={t('me.prescriptions.deleteConfirm')} />
          <Button type="submit" variant="danger">
            {t('me.prescriptions.delete')}
          </Button>
        </Form>
      </Card>
    </div>
  )
}
