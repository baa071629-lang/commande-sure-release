import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

// Android (Capacitor) is the only distribution target — no PWA manifest, service worker,
// or install prompt. Vite stays as the build tool.
export default defineConfig({
  server: {
    host: true,
    allowedHosts: true,
  },
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // `e2e/*.spec.ts` are real Playwright tests (run via `npx playwright test`, see
    // playwright.config.ts) — Vitest's default glob would otherwise also try to run them with the
    // wrong `test`/`expect` globals.
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
  },
})
