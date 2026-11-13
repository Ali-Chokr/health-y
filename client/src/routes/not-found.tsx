import { Link, data } from 'react-router'
import type { Route } from './+types/not-found'
import layout from '@/components/Layout.module.css'
import typography from '@/styles/typography.module.css'

export const meta: Route.MetaFunction = () => [{ title: 'Page not found · Health-y' }]

// A real 404 status (instead of redirecting home) so search engines don't index unknown URLs.
export function loader() {
  return data(null, { status: 404 })
}

export default function NotFound() {
  return (
    <div className={layout.pageCenter}>
      <section>
        <h1 className={typography.h1}>Page not found</h1>
        <p>The page you&apos;re looking for doesn&apos;t exist.</p>
        <Link to="/">Go to the home page</Link>
      </section>
    </div>
  )
}
