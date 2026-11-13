import { type RouteConfig, index, layout, route } from '@react-router/dev/routes'

// Every URL the app answers. Pages with UI live in src/pages/; route modules
// without their own UI (guards, auth endpoints, redirects, 404) live in src/routes/.
export default [
  layout('components/Layout.tsx', [
    // Public pages: rendered on the server for search engines and a fast first paint.
    index('pages/HomePage.tsx'),
    route('auth', 'pages/AuthPage.tsx'),

    // Account area: the guard sends visitors to /auth before anything renders.
    layout('routes/require-auth.tsx', [route('me', 'pages/me/MeOverviewPage.tsx')]),

    route('dashboard', 'routes/redirect.ts', { id: 'redirect-dashboard' }),
    route('*', 'routes/not-found.tsx'),
  ]),

  // Endpoints without UI.
  route('auth/confirm', 'routes/auth.confirm.ts'),
  route('auth/sign-out', 'routes/auth.sign-out.ts'),
  route('lang', 'routes/lang.ts'),
] satisfies RouteConfig
