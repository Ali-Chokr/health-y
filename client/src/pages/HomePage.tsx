import { redirect } from 'react-router'
import type { Route } from './+types/HomePage'
import { userContext } from '@/features/auth/auth.server'
import styles from './HomePage.module.css'
import typography from '@/styles/typography.module.css'

export const meta: Route.MetaFunction = () => [
  { title: 'Health-y' },
  {
    name: 'description',
    content: 'Track your prescriptions, stay on schedule, and take control of your health.',
  },
]

export function loader({ context }: Route.LoaderArgs) {
  // Signed-in users go straight to their dashboard.
  if (context.get(userContext)) throw redirect('/dashboard')
  return null
}

export default function HomePage() {
  return (
    <div className={styles.pageCenter}>
      <section className={styles.heroPanel}>
        <p className={styles.eyebrow}>Health-y platform</p>
        <h1 className={typography.h1}>Welcome to your medication companion</h1>
        <p className={styles.lead}>
          Track your prescriptions, stay on schedule, and take control of your health.
        </p>
        <a
          href="/auth"
          className="inline-flex items-center px-6 py-3 rounded-lg font-medium text-base transition-colors bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)]"
        >
          Get started
        </a>
      </section>
    </div>
  )
}
