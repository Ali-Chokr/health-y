import { Link, data, useFetcher } from 'react-router'
import type { Route } from './+types/AdminReportsPage'
import { requireAdmin, supabaseContext } from '@/features/auth/auth.server'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import type { MessageKey } from '@/i18n/messages'
import { Button } from '@/components/ui/Button'
import { Alert, Badge, Card, EmptyState } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'

const STATUSES = ['open', 'resolved', 'dismissed'] as const
type Status = (typeof STATUSES)[number]

type Report = {
  id: string
  kind: string
  message: string | null
  status: Status
  created_at: string
  resolved_at: string | null
  resolution_note: string | null
  provider: { id: string; name: string } | null
}

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'admin.reports.title')

export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdmin({ url, context })
  const status = (STATUSES as readonly string[]).includes(url.searchParams.get('status') ?? '') ? (url.searchParams.get('status') as Status) : 'open'
  const { data: reports, error } = await context
    .get(supabaseContext)
    .from('listing_reports')
    .select('id, kind, message, status, created_at, resolved_at, resolution_note, provider:providers(id, name)')
    .eq('status', status)
    .order('created_at', { ascending: status === 'open' })
    .limit(100)
  if (error) throw error
  return { status, reports: reports as unknown as Report[] }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdmin({ url, context })
  const form = await request.formData()
  const status = form.get('status')
  if (status !== 'resolved' && status !== 'dismissed') return data({ ok: false as const }, { status: 400 })

  const { error } = await context.get(supabaseContext).rpc('resolve_listing_report', {
    p_report_id: String(form.get('report_id') ?? ''),
    p_status: status,
    p_note: String(form.get('note') ?? '').slice(0, 500),
  })
  if (error) return data({ ok: false as const }, { status: 400 })
  return { ok: true as const }
}

export default function AdminReportsPage({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  const { status, reports } = loaderData

  return (
    <div className="space-y-4">
      <p className="text-ink-2">{t('admin.reports.description')}</p>
      <div className="flex gap-2">
        {STATUSES.map((s) => (
          <Link
            key={s}
            to={`?status=${s}`}
            className={`rounded-full px-3 py-1 text-sm ${s === status ? 'bg-accent text-white' : 'bg-surface-2 text-ink-2 hover:bg-line'}`}
          >
            {t(`admin.reports.status.${s}` as MessageKey)}
          </Link>
        ))}
      </div>
      {reports.length === 0 ? (
        <EmptyState title={t('admin.reports.empty')} />
      ) : (
        <ul className="space-y-3">
          {reports.map((report) => (
            <ReportItem key={report.id} report={report} />
          ))}
        </ul>
      )}
    </div>
  )
}

function ReportItem({ report }: { report: Report }) {
  const { t, dateTime } = useI18n()
  const fetcher = useFetcher<typeof action>()
  const busy = fetcher.state !== 'idle'

  return (
    <Card as="li" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {report.provider ? (
          <Link to={`/providers/${report.provider.id}`} className={linkClasses}>
            {report.provider.name}
          </Link>
        ) : (
          <span />
        )}
        <Badge tone="warning">{t(`provider.report.kind.${report.kind}` as MessageKey)}</Badge>
      </div>
      {report.message && <p className="whitespace-pre-line text-sm">{report.message}</p>}
      <p className="text-xs text-ink-3">{t('admin.reports.reported', { date: dateTime(report.created_at) })}</p>
      {report.status === 'open' ? (
        <fetcher.Form method="post" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="report_id" value={report.id} />
          <Input name="note" placeholder={t('admin.reports.note')} maxLength={500} className="max-w-xs" aria-label={t('admin.reports.note')} />
          <Button type="submit" name="status" value="resolved" size="sm" disabled={busy}>
            {t('admin.reports.resolve')}
          </Button>
          <Button type="submit" name="status" value="dismissed" size="sm" variant="ghost" disabled={busy}>
            {t('admin.reports.dismiss')}
          </Button>
          {fetcher.data && !fetcher.data.ok && <Alert tone="error">{t('common.error.generic')}</Alert>}
        </fetcher.Form>
      ) : (
        <p className="text-xs text-ink-3">
          {report.resolved_at && t('admin.reports.closedOn', { date: dateTime(report.resolved_at) })}
          {report.resolution_note && ` · ${report.resolution_note}`}
        </p>
      )}
    </Card>
  )
}
