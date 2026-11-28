import type { Config } from '@react-router/dev/config'

export default {
  // root.tsx, routes.ts and the route modules live in src/ (React Router's default is app/).
  appDirectory: 'src',
  // Render pages on the server: public pages are indexable by search engines
  // and show up quickly on slow phones.
  ssr: true,
  future: {
    // Middleware (used for auth in root.tsx) becomes the default in React Router v8.
    v8_middleware: true,
  },
} satisfies Config
