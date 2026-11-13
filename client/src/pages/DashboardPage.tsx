import { Form } from 'react-router'
import type { Route } from './+types/DashboardPage'
import { useAuth } from '@/hooks/useAuth'
import { usePrescriptions } from '@/hooks/useDatabase'
import { AddPrescriptionForm } from '@/features/prescriptions/AddPrescriptionForm'
import { PrescriptionCard } from '@/features/prescriptions/PrescriptionCard'
import styles from './DashboardPage.module.css'
import primitives from '@/styles/primitives.module.css'
import typography from '@/styles/typography.module.css'

export const meta: Route.MetaFunction = () => [{ title: 'Dashboard · Health-y' }]

// Only signed-in users get here: routes/require-auth.tsx guards this page.
export default function DashboardPage() {
  const { user } = useAuth()
  const { data: prescriptions = [], isLoading: isPrescriptionsLoading, error } = usePrescriptions()

  return (
    <div className={styles.dashboardContainer}>
      <section className={styles.dashboardHeader}>
        <h1 className={typography.h1}>Welcome{user?.email ? `, ${user.email}` : ''}</h1>
        <Form method="post" action="/auth/sign-out">
          <button
            type="submit"
            className="inline-flex items-center px-4 py-2 rounded-md font-medium text-sm transition-colors bg-[var(--surface-2)] text-[var(--ink-1)] hover:bg-[#ddd5cc]"
          >
            Sign out
          </button>
        </Form>
      </section>

      <section className={styles.dashboardPrescriptions}>
        <div className={styles.prescriptionsTop}>
          <h2 className={typography.h2}>Your prescriptions</h2>
          <AddPrescriptionForm />
        </div>

        {isPrescriptionsLoading ? (
          <p>Loading prescriptions...</p>
        ) : error ? (
          <div className={`${primitives.alert} ${primitives.alertError}`}>
            Failed to load prescriptions: {error instanceof Error ? error.message : 'Unknown error'}
          </div>
        ) : prescriptions.length === 0 ? (
          <p className={styles.placeholder}>No prescriptions added yet. Start by adding your first prescription.</p>
        ) : (
          <div className={styles.prescriptionsGrid}>
            {prescriptions.map((prescription) => (
              <PrescriptionCard key={prescription.id} prescription={prescription} />
            ))}
          </div>
        )}
      </section>

      <section className={styles.dashboardContent}>
        <article className={styles.dashboardCard}>
          <h2 className={typography.h2}>Adherence summary</h2>
          <p className={styles.placeholder}>Track your medication adherence here once you add prescriptions.</p>
        </article>
      </section>
    </div>
  )
}
