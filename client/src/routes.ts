import { type RouteConfig, index, layout, route } from '@react-router/dev/routes'

// Every URL the app answers. Pages with UI live in src/pages/; route modules
// without their own UI (guards, auth endpoints, redirects, 404) live in src/routes/.
export default [
  layout('components/Layout.tsx', [
    // Public pages: rendered on the server for search engines and a fast first paint.
    index('pages/HomePage.tsx'),
    route('find', 'pages/find/FindPage.tsx'),
    route('assistant', 'pages/assistant/AssistantPage.tsx'),
    route('providers/:id', 'pages/providers/ProviderPage.tsx'),
    route('info', 'pages/info/InfoPage.tsx'),
    route('info/professionals', 'pages/info/ProfessionalsPage.tsx'),
    route('info/topics/:slug', 'pages/info/TopicPage.tsx'),
    route('info/medications/:slug', 'pages/info/MedicationPage.tsx'),
    route('auth', 'pages/AuthPage.tsx'),
    route('auth/forgot', 'pages/ForgotPasswordPage.tsx'),
    route('auth/reset', 'pages/ResetPasswordPage.tsx'),
    // Only in the local demo (npm run demo); a 404 everywhere else.
    route('demo/inbox', 'pages/DemoInboxPage.tsx'),

    // Signed-in areas: the guard sends visitors to /auth before anything renders.
    layout('routes/require-auth.tsx', [
      route('providers/:id/book/:slotId', 'pages/providers/BookPage.tsx'),
      route('providers/:id/claim', 'pages/providers/ClaimPage.tsx'),

      route('me', 'pages/me/MeLayout.tsx', [
        index('pages/me/MeOverviewPage.tsx'),
        route('prescriptions', 'pages/me/PrescriptionsPage.tsx'),
        route('prescriptions/:id', 'pages/me/PrescriptionEditPage.tsx'),
        route('appointments', 'pages/me/AppointmentsPage.tsx'),
        route('orders', 'pages/me/OrdersPage.tsx'),
        route('saved', 'pages/me/SavedPage.tsx'),
        route('notifications', 'pages/me/NotificationsPage.tsx'),
        route('privacy', 'pages/me/PrivacyPage.tsx'),
      ]),

      route('portal', 'pages/portal/PortalIndexPage.tsx'),
      route('portal/:providerId', 'pages/portal/PortalLayout.tsx', [
        index('pages/portal/PortalOverviewPage.tsx'),
        route('bookings', 'pages/portal/PortalBookingsPage.tsx'),
        route('slots', 'pages/portal/PortalSlotsPage.tsx'),
        route('requests', 'pages/portal/PortalRequestsPage.tsx'),
        route('orders', 'pages/portal/PortalOrdersPage.tsx'),
        route('listing', 'pages/portal/PortalListingPage.tsx'),
      ]),

      route('admin', 'pages/admin/AdminLayout.tsx', [
        index('routes/redirect.ts', { id: 'redirect-admin' }),
        route('reports', 'pages/admin/AdminReportsPage.tsx'),
        route('claims', 'pages/admin/AdminClaimsPage.tsx'),
      ]),
    ]),

    route('dashboard', 'routes/redirect.ts', { id: 'redirect-dashboard' }),
    route('*', 'routes/not-found.tsx'),
  ]),

  // Endpoints without UI.
  route('auth/confirm', 'routes/auth.confirm.ts'),
  route('auth/sign-out', 'routes/auth.sign-out.ts'),
  route('lang', 'routes/lang.ts'),
  route('me/privacy/export', 'routes/me.export.ts'),
] satisfies RouteConfig
