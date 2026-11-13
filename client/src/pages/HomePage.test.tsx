import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createRoutesStub } from 'react-router'
import { I18nProvider } from '@/i18n/I18nProvider'
import { AuthProvider } from '@/features/auth/AuthProvider'
import type { Locale } from '@/i18n/config'
import HomePage from './HomePage'

function renderHome(locale: Locale, signedIn = false) {
  const Stub = createRoutesStub([{ path: '/', Component: HomePage }])
  render(
    <I18nProvider locale={locale}>
      <AuthProvider user={signedIn ? { id: 'user-1', email: 'pat@example.com' } : null}>
        <Stub initialEntries={['/']} />
      </AuthProvider>
    </I18nProvider>,
  )
}

describe('HomePage', () => {
  it('is in French by default and open to visitors', async () => {
    renderHome('fr')
    expect(await screen.findByRole('heading', { level: 1, name: /trouvez le bon soin/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Créer un compte' })).toHaveAttribute('href', '/auth?mode=signup')
  })

  it('renders in English', async () => {
    renderHome('en')
    expect(await screen.findByRole('heading', { level: 1, name: /find the right care/i })).toBeInTheDocument()
  })

  it('sends signed-in users to their health space instead of sign-up', async () => {
    renderHome('en', true)
    expect(await screen.findByRole('link', { name: 'Go to my health' })).toHaveAttribute('href', '/me')
  })
})
