// Ensure @tailwindcss/vite is installed via: npm install -D @tailwindcss/vite
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import { reactRouter } from '@react-router/dev/vite'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  // reactRouter() takes over from @vitejs/plugin-react here: it handles JSX, hot reload
  // and server rendering. Tests still use @vitejs/plugin-react (see vitest.config.ts).
  plugins: [tailwindcss(), reactRouter()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
