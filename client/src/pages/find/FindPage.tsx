import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { Route } from './+types/FindPage'
import { supabaseContext } from '@/features/auth/auth.server'
import {
  interpretQuery,
  listBoroughs,
  listSpecialties,
  resolveLocation,
  searchProviders,
} from '@/features/directory/directory.server'
import { PAGE_SIZE, filtersToParams, parseFilters, specialtyName } from '@/features/directory/directory'
import { OFFICIAL_LINKS } from '@/features/directory/official'
import { ResultCard } from '@/features/directory/components/ResultCard'
import ResultsMap, { type MapPoint } from '@/features/directory/components/ResultsMap'
import { SearchForm } from '@/features/directory/components/SearchForm'
import { useI18n } from '@/i18n/context'
import { pageMeta } from '@/i18n/meta'
import { useHydrated } from '@/utils/useHydrated'
import { Button } from '@/components/ui/Button'
import { Alert, Card, EmptyState, PageHeader } from '@/components/ui/Card'
import { linkClasses } from '@/components/ui/styles'

export const meta: Route.MetaFunction = ({ matches }) => pageMeta(matches, 'find.title', { descriptionKey: 'find.meta.description' })

export async function loader({ url, context }: Route.LoaderArgs) {
  const supabase = context.get(supabaseContext)
  const filters = parseFilters(url.searchParams)
  const [specialties, boroughs] = await Promise.all([listSpecialties(supabase), listBoroughs(supabase)])
  const location = await resolveLocation(supabase, filters, boroughs)
  const query = interpretQuery(filters, specialties)
  const { results, total } = await searchProviders(supabase, filters, location, query)

  return { filters, specialties, location, query, results, total }
}

export default function FindPage({ loaderData }: Route.ComponentProps) {
  const { t, tp, locale } = useI18n()
  const hydrated = useHydrated()
  const [showMap, setShowMap] = useState(false)
  const { filters, specialties, location, query, results, total } = loaderData

  const service = specialties.find((s) => s.code === query.service)
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const center = location.status === 'found' ? { lat: location.lat, lng: location.lng } : null
  const points = useMemo<MapPoint[]>(() => results.map((r) => ({ id: r.id, name: r.name, lat: r.latitude, lng: r.longitude })), [results])
  const pageLink = (page: number) => `/find?${filtersToParams({ ...filters, page })}`

  return (
    <div className="space-y-6">
      <PageHeader title={t('find.title')} />

      <Card>
        <SearchForm specialties={specialties} filters={filters} withFilters />
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <section aria-live="polite" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-medium">
              {tp('find.results.count', total)}
              {location.status === 'found' &&
                ` ${t('find.results.near', { place: location.label ?? t('find.results.yourLocation') })}`}
            </p>
            {hydrated && results.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => setShowMap((v) => !v)} aria-expanded={showMap}>
                {t(showMap ? 'find.map.hide' : 'find.map.show')}
              </Button>
            )}
          </div>

          {query.fromKeyword && service && <p className="text-sm text-ink-2">{t('find.results.interpreted', { service: specialtyName(service, locale) })}</p>}
          {service?.requires_referral && <Alert tone="info">{t('find.results.referral')}</Alert>}
          {location.status === 'unknown' && <Alert tone="warning">{t('find.results.unknownPlace', { place: location.input })}</Alert>}
          {location.status === 'none' && results.length > 0 && <p className="text-sm text-ink-3">{t('find.results.noLocation')}</p>}

          {showMap && hydrated && (
            <ResultsMap points={points} center={center} label={t('find.map.label')} youLabel={t('find.map.you')} />
          )}

          {results.length === 0 ? (
            <EmptyState title={t('find.results.empty')}>{t('find.results.emptyHint')}</EmptyState>
          ) : (
            <ul className="space-y-3">
              {results.map((result) => (
                <ResultCard key={result.id} result={result} service={service?.code} />
              ))}
            </ul>
          )}

          {pages > 1 && (
            <nav aria-label={t('find.pagination.label')} className="flex items-center justify-between gap-3 text-sm">
              {filters.page > 1 ? (
                <Link to={pageLink(filters.page - 1)} className={linkClasses}>
                  ← {t('find.pagination.prev')}
                </Link>
              ) : (
                <span />
              )}
              <span className="text-ink-3">{t('find.pagination.page', { page: filters.page, pages })}</span>
              {filters.page < pages ? (
                <Link to={pageLink(filters.page + 1)} className={linkClasses}>
                  {t('find.pagination.next')} →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </section>

        <aside className="space-y-3">
          <Card className="space-y-3 text-sm">
            <h2 className="font-semibold">{t('find.official.title')}</h2>
            <ul className="space-y-2 text-ink-2">
              <li>
                <a href={OFFICIAL_LINKS.rvsq} target="_blank" rel="noreferrer" className={linkClasses}>
                  {t('find.official.rvsq')}
                </a>
              </li>
              <li>
                <a href={OFFICIAL_LINKS.clicSante} target="_blank" rel="noreferrer" className={linkClasses}>
                  {t('find.official.clicsante')}
                </a>
              </li>
              <li>{t('find.official.gamf')}</li>
              <li>{t('find.official.811')}</li>
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  )
}
