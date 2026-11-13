import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RouterContextProvider, createRoutesStub } from 'react-router'
import { userContext } from '@/features/auth/auth.server'
import HomePage, { loader } from './HomePage'

describe('HomePage', () => {
  it('renders the welcome message', async () => {
    const Stub = createRoutesStub([{ path: '/', Component: HomePage }])
    render(<Stub initialEntries={['/']} />)

    expect(await screen.findByRole('heading', { name: /welcome to your medication companion/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /get started/i })).toHaveAttribute('href', '/auth')
  })

  it('sends signed-in users to their dashboard', () => {
    const url = new URL('http://localhost/')
    const context = new RouterContextProvider()
    context.set(userContext, { id: 'user-1', email: 'pat@example.com' })

    let thrown: unknown
    try {
      loader({ request: new Request(url), url, pattern: '/', params: {}, context })
    } catch (error) {
      thrown = error
    }

    expect((thrown as Response).headers.get('Location')).toBe('/dashboard')
  })

  it('lets visitors stay on the home page', () => {
    const url = new URL('http://localhost/')
    expect(loader({ request: new Request(url), url, pattern: '/', params: {}, context: new RouterContextProvider() })).toBeNull()
  })
})
