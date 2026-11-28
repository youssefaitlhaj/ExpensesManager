import { defineConfig, configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { VitePWA } from 'vite-plugin-pwa'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  // The version shown in Settings: package.json's, plus the commit Vercel
  // built from, so a screenshot says exactly which build someone is on.
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_BUILD__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7)),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Expenger',
        short_name: 'Expenger',
        description: 'Track your monthly salary, expenses, and budgets.',
        theme_color: '#1f5c45',
        background_color: '#e8f1eb',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        navigateFallback: '/index.html',
        // Never precache the auth callback; it must always hit the network.
        navigateFallbackDenylist: [/^\/auth/],
        runtimeCaching: [
          {
            // Read-only Supabase traffic: serve from network, fall back to the last
            // response when offline. Writes are POST/PATCH/DELETE and are never cached.
            urlPattern: ({ url, request }) =>
              request.method === 'GET' && /\/rest\/v1\//.test(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-data',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 7 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    // Vitest's file discovery doesn't consult .gitignore, so a linked git
    // worktree checked out under .claude/worktrees/ (a full nested copy of
    // this same repo, own node_modules included) would otherwise be crawled
    // too -- doubling every test file and colliding on two copies of React.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
})
