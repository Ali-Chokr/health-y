import { Link, data } from 'react-router'
import type { Route } from './+types/DemoInboxPage'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { getSupabaseConfig, isDemo } from '@/utils/env.server'
import { safeRedirect } from '@/utils/safeRedirect'
import { Alert, Card, EmptyState, PageHeader } from '@/components/ui/Card'
import { buttonClasses, linkClasses } from '@/components/ui/styles'

type DemoMail = {
  kind: 'signup' | 'recovery' | 'no_account'
  to: string
  sent_at: string
  /** A path on this site; null when no email was sent. */
  link: string | null
}

export const meta: Route.MetaFunction = ({ matches }) => [
  ...pageMeta(matches, 'demo.inbox.title'),
  { name: 'robots', content: 'noindex' },
]

/** Keeps only the path, so a link can only lead to a page of this site. */
function sitePath(link: string | null): string | null {
  if (!link) return null
  try {
    const url = new URL(link)
    const path = safeRedirect(`${url.pathname}${url.search}`, '')
    return path || null
  } catch {
    return null
  }
}

/**
 * The emails the local Supabase stand-in would have sent (server/local/stand-in.mjs keeps them).
 * This page exists only in the demo: everywhere else it's a 404.
 */
export async function loader() {
  if (!isDemo()) throw data(null, { status: 404 })
  try {
    const response = await fetch(new URL('/demo/mail', getSupabaseConfig().url))
    if (!response.ok) return { mails: null }
    const { mails } = (await response.json()) as { mails: (DemoMail & { link: string | null })[] }
    return { mails: mails.map((mail) => ({ ...mail, link: sitePath(mail.link) })) }
  } catch {
    return { mails: null }
  }
}

export default function DemoInboxPage({ loaderData }: Route.ComponentProps) {
  const { t, dateTime } = useI18n()
  const { mails } = loaderData

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title={t('demo.inbox.title')}
        description={t('demo.inbox.lead')}
        actions={
          <Link to="/demo/inbox" className={buttonClasses({ variant: 'outline', size: 'sm' })}>
            {t('demo.inbox.refresh')}
          </Link>
        }
      />

      {mails === null ? (
        <Alert tone="error">{t('demo.inbox.unavailable')}</Alert>
      ) : mails.length === 0 ? (
        <EmptyState title={t('demo.inbox.empty')} />
      ) : (
        <ul className="space-y-3">
          {mails.map((mail, index) => (
            <Card as="li" key={`${mail.sent_at}-${index}`} className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{t(`demo.inbox.kind.${mail.kind}`)}</h2>
                <span className="text-xs text-ink-3">{dateTime(mail.sent_at)}</span>
              </div>
              <p className="text-sm text-ink-2">{t('demo.inbox.to', { to: mail.to })}</p>
              {mail.kind === 'no_account' ? (
                <p className="text-sm text-ink-2">{t('demo.inbox.noAccount')}</p>
              ) : (
                mail.link && (
                  // A full page load: the link goes through /auth/confirm, which has no page of its own.
                  <a href={mail.link} className={`${linkClasses} inline-block text-sm font-medium`}>
                    {t('demo.inbox.open')} →
                  </a>
                )
              )}
            </Card>
          ))}
        </ul>
      )}
    </div>
  )
}
