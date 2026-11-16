import { Link } from 'react-router'
import { useI18n } from '@/i18n/context'
import type { MessageKey } from '@/i18n/messages'
import { Badge, Card } from '@/components/ui/Card'
import { linkClasses } from '@/components/ui/styles'
import { languageNames, type SearchResult } from '../directory'
import { CoverageBadge } from './CoverageBadge'

/** `service`: the kind of care searched for, opened on the provider's page. */
export function ResultCard({ result, service }: { result: SearchResult; service?: string }) {
  const { t, km, intlLocale } = useI18n()

  return (
    <Card as="li" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg leading-snug">
            <Link to={service ? `/providers/${result.id}?${new URLSearchParams({ service })}` : `/providers/${result.id}`} className="hover:text-accent-strong hover:underline">
              {result.name}
            </Link>
          </h2>
          <p className="text-sm text-ink-2">
            {t(`directory.type.${result.type}` as MessageKey)} · {t(`directory.network.${result.network}` as MessageKey)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 text-sm">
          {result.distance_km !== null && <span className="font-semibold text-ink-1">{km(result.distance_km)}</span>}
          <Badge tone={result.open_now ? 'success' : 'neutral'}>{t(result.open_now ? 'card.open' : 'card.closed')}</Badge>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {result.coverage && <CoverageBadge coverage={result.coverage} />}
        {result.is_partner && result.booking_enabled && <Badge tone="accent">{t('card.bookOnline')}</Badge>}
        {result.accepting_new_patients && <Badge tone="accent">{t('card.accepting')}</Badge>}
        {result.registry_verified && <Badge>✓ {t('card.verified')}</Badge>}
      </div>

      <p className="text-sm text-ink-2">{result.address}</p>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {result.phone && (
          <a href={`tel:${result.phone}`} className={linkClasses}>
            {t('card.call')} {result.phone}
          </a>
        )}
        <span className="text-xs text-ink-3">{t('card.languages', { languages: languageNames(result.languages, intlLocale) })}</span>
      </div>
    </Card>
  )
}
