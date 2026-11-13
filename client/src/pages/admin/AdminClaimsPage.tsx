import { Link, useFetcher } from 'react-router'
import type { Route } from './+types/AdminClaimsPage'
import { requireAdmin, supabaseContext } from '@/features/auth/auth.server'
import { listClaims, reviewClaim, type Claim } from '@/features/claims/claims.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { Button } from '@/components/ui/Button'
import { Card, EmptyState } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

const STATUSES = ['pending', 'approved', 'rejected'] as const

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'admin.claims.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdmin({ url, context })
  const requested = url.searchParams.get('status')
  const status = (STATUSES as readonly string[]).includes(requested ?? '') ? (requested as Claim['status']) : 'pending'
  return { status, claims: await listClaims(context.get(supabaseContext), status) }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdmin({ url, context })
  const form = await request.formData()
  await reviewClaim(context.get(supabaseContext), String(form.get('claim_id') ?? ''), form.get('decision') === 'approve', String(form.get('note') ?? ''))
  return { ok: true }
}

export default function AdminClaimsPage({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { status, claims } = loaderData

  return (
    <div className="space-y-4">
      <p className="text-ink-2">{t('admin.claims.description')}</p>
      <div className="flex gap-2">
        {STATUSES.map((s) => (
          <Link
            key={s}
            to={`?status=${s}`}
            className={`rounded-full px-3 py-1 text-sm ${s === status ? 'bg-accent text-white' : 'bg-surface-2 text-ink-2 hover:bg-line'}`}
          >
            {t(`admin.claims.status.${s}` as MessageKey)}
          </Link>
        ))}
      </div>
      {claims.length === 0 ? (
        <EmptyState title={t('admin.claims.empty')} />
      ) : (
        <ul className="space-y-3">
          {claims.map((claim) => (
            <ClaimItem key={claim.id} claim={claim} />
          ))}
        </ul>
      )}
    </div>
  )
}

function ClaimItem({ claim }: { claim: Claim }) {
  const { t, dateTime } = useI18n()
  const fetcher = useFetcher()
  const busy = fetcher.state !== 'idle'

  return (
    <Card as="li" className="space-y-2">
      {claim.provider && (
        <Link to={`/providers/${claim.provider.id}`} className={linkClasses}>
          {claim.provider.name}
        </Link>
      )}
      <p className="font-medium">{t('admin.claims.who', { name: claim.contact_name, role: claim.role_title })}</p>
      <p className="text-sm text-ink-2">{t('admin.claims.permit', { order: claim.professional_order ?? '—', permit: claim.permit_number ?? '—' })}</p>
      {claim.phone && <p className="text-sm text-ink-2">{claim.phone}</p>}
      {claim.message && <p className="whitespace-pre-line text-sm">{claim.message}</p>}
      <p className="text-xs text-ink-3">{dateTime(claim.created_at)}</p>
      {claim.status === 'pending' ? (
        <fetcher.Form method="post" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="claim_id" value={claim.id} />
          <Input name="note" maxLength={500} placeholder={t('admin.reports.note')} aria-label={t('admin.reports.note')} className="max-w-xs" />
          <Button type="submit" name="decision" value="approve" size="sm" disabled={busy}>
            {t('admin.claims.approve')}
          </Button>
          <Button type="submit" name="decision" value="reject" size="sm" variant="ghost" disabled={busy}>
            {t('admin.claims.reject')}
          </Button>
        </fetcher.Form>
      ) : (
        claim.review_note && <p className="text-xs text-ink-3">{claim.review_note}</p>
      )}
    </Card>
  )
}
