import { Form, Link, useSubmit } from 'react-router'
import { useI18n } from '@/i18n/context'
import type { MessageKey } from '@/i18n/messages'
import { Button } from '@/components/ui/Button'
import { Checkbox, Field, Input, Select } from '@/components/ui/Field'
import { linkClasses } from '@/components/ui/styles'
import {
  COST_FILTERS,
  DEFAULT_RADIUS_KM,
  LANGUAGES,
  RADII_KM,
  languageNames,
  specialtyName,
  type CostFilter,
  type SearchFilters,
  type Specialty,
} from '../directory'
import { UseMyLocation } from './UseMyLocation'

type SearchFormProps = {
  specialties: Specialty[]
  filters?: Partial<SearchFilters>
  /** The Care Finder page shows every filter; the home page only the essentials. */
  withFilters?: boolean
}

export function SearchForm({ specialties, filters = {}, withFilters = false }: SearchFormProps) {
  const { t, locale, intlLocale } = useI18n()
  const submit = useSubmit()
  const sorted = [...specialties].sort((a, b) => specialtyName(a, locale).localeCompare(specialtyName(b, locale), intlLocale))
  const cost = new Set(filters.cost ?? [])
  const usingGps = filters.lat !== undefined && filters.lng !== undefined

  return (
    <Form
      method="get"
      action="/find"
      role="search"
      className="space-y-4"
      onSubmit={(event) => {
        // With JavaScript, keep the URL short: drop empty fields, and a typed place wins over GPS.
        event.preventDefault()
        const params = new URLSearchParams()
        const data = new FormData(event.currentTarget)
        const near = String(data.get('near') ?? '').trim()
        for (const [key, value] of data) {
          if (typeof value !== 'string' || value.trim() === '') continue
          if (near && (key === 'lat' || key === 'lng')) continue
          params.append(key, value.trim())
        }
        void submit(params, { method: 'get', action: '/find' })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_auto] lg:items-end">
        <Field label={t('find.form.service')} htmlFor="service">
          <Select id="service" name="service" defaultValue={filters.service ?? ''}>
            <option value="">{t('find.form.anyService')}</option>
            {sorted.map((s) => (
              <option key={s.code} value={s.code}>
                {specialtyName(s, locale)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('find.form.q')} htmlFor="q">
          <Input id="q" name="q" type="search" defaultValue={filters.q ?? ''} placeholder={t('find.form.qPlaceholder')} maxLength={80} />
        </Field>
        <Field label={t('find.form.near')} htmlFor="near">
          <Input
            id="near"
            name="near"
            defaultValue={filters.near ?? ''}
            placeholder={usingGps ? t('find.results.yourLocation') : t('find.form.nearPlaceholder')}
            autoComplete="postal-code"
            maxLength={60}
          />
          <input type="hidden" name="lat" defaultValue={usingGps ? filters.lat!.toFixed(5) : ''} />
          <input type="hidden" name="lng" defaultValue={usingGps ? filters.lng!.toFixed(5) : ''} />
        </Field>
        <Button type="submit" size="lg" className="sm:col-span-2 lg:col-span-1">
          {t('find.form.submit')}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <UseMyLocation />
        <label className="flex items-center gap-2 text-sm text-ink-2">
          {t('find.form.radius')}
          <Select name="radius" defaultValue={String(filters.radius ?? DEFAULT_RADIUS_KM)} className="w-auto py-1">
            {RADII_KM.map((km) => (
              <option key={km} value={km}>
                {t('find.form.radiusOption', { km })}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {withFilters && (
        <details className="rounded-xl border border-line bg-surface-1 p-4" open={hasFilters(filters)}>
          <summary className="cursor-pointer text-sm font-semibold">{t('find.filters.title')}</summary>
          <div className="mt-4 grid gap-5 md:grid-cols-3">
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">{t('find.filters.cost')}</legend>
              {(Object.keys(COST_FILTERS) as CostFilter[]).map((c) => (
                <Checkbox key={c} name="cost" value={c} defaultChecked={cost.has(c)} label={t(`find.filters.cost.${c}` as MessageKey)} className="flex" />
              ))}
            </fieldset>

            <div className="space-y-3">
              <Field label={t('find.filters.network')} htmlFor="network">
                <Select id="network" name="network" defaultValue={filters.network ?? ''}>
                  <option value="">{t('find.filters.networkAny')}</option>
                  <option value="public">{t('find.filters.networkPublic')}</option>
                  <option value="private">{t('find.filters.networkPrivate')}</option>
                </Select>
              </Field>
              <Field label={t('find.filters.language')} htmlFor="lang">
                <Select id="lang" name="lang" defaultValue={filters.lang ?? ''}>
                  <option value="">{t('find.filters.anyLanguage')}</option>
                  {LANGUAGES.map((code) => (
                    <option key={code} value={code}>
                      {languageNames([code], intlLocale)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">{t('find.filters.more')}</legend>
              <Checkbox name="open" value="1" defaultChecked={filters.open} label={t('find.filters.open')} className="flex" />
              <Checkbox name="wheelchair" value="1" defaultChecked={filters.wheelchair} label={t('find.filters.wheelchair')} className="flex" />
              <Checkbox name="accepting" value="1" defaultChecked={filters.accepting} label={t('find.filters.accepting')} className="flex" />
              <Checkbox name="bookable" value="1" defaultChecked={filters.bookable} label={t('find.filters.bookable')} className="flex" />
            </fieldset>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Button type="submit">{t('find.form.submit')}</Button>
            <Link to="/find" className={`${linkClasses} text-sm`}>
              {t('find.filters.reset')}
            </Link>
          </div>
        </details>
      )}
    </Form>
  )
}

function hasFilters(filters: Partial<SearchFilters>) {
  return Boolean(filters.network || filters.lang || filters.open || filters.wheelchair || filters.accepting || filters.bookable || filters.cost?.length)
}
