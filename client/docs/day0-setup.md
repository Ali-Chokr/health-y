# App setup

The full setup (database, Supabase settings, environment variables, scripts) is in the main [README](../../README.md#quick-start). The short version for the app:

## Requirements

- Node.js 20.6 or newer (22 recommended)
- npm 10 or newer (`package.json` pins npm 11.6.2)

## Quick start

1. `npm ci`
2. Copy `.env.example` to `.env.local`, then set `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
3. `npm run dev`, then open http://localhost:5173.

## Troubleshooting

- **"Missing required environment variable: SUPABASE_URL".** Check that `.env.local` exists and sets both Supabase values. `npm run start` doesn't read that file; use `npm run start:local`.
- **On Windows, every test fails with `Cannot read properties of undefined (reading 'config')`.** Open the terminal at `D:\Projects\health-y\client`, with an uppercase drive letter, and run the tests again.
