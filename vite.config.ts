import { defineConfig, configDefaults } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { VitePWA } from 'vite-plugin-pwa'
import { PALETTES, paletteAssets, type Palette } from './src/lib/palettes.ts'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

/** A palette's light-theme colour from src/index.css, as a hex string. */
const css = readFileSync(new URL('./src/index.css', import.meta.url), 'utf8')
function colour(palette: Palette, name: string) {
  const block = css.match(new RegExp(`\\[data-palette="${palette}"\\]\\[data-theme="light"\\]\\s*\\{([^}]*)\\}`))?.[1]
  const rgb = block?.match(new RegExp(`--${name}:\\s*(\\d+) (\\d+) (\\d+);`))
  if (!rgb) throw new Error(`No --${name} for ${palette} in src/index.css`)
  return '#' + rgb.slice(1).map((v) => Number(v).toString(16).padStart(2, '0')).join('')
}

/**
 * One web manifest per colour theme, each pointing at that theme's icons
 * (brand/generate-icons.py). index.html links the one for the saved theme, so
 * installing the app gives it the icon in the colours the person chose.
 */
function paletteManifests(): Plugin {
  return {
    name: 'palette-manifests',
    apply: 'build',
    generateBundle() {
      for (const palette of PALETTES) {
        const { manifest, icons } = paletteAssets(palette)
        this.emitFile({
          type: 'asset',
          fileName: manifest.slice(1),
          source: JSON.stringify({
            name: 'Expenger',
            short_name: 'Expenger',
            description: 'Track your monthly salary, expenses, and budgets.',
            theme_color: colour(palette, 'accent'),
            background_color: colour(palette, 'canvas'),
            display: 'standalone',
            orientation: 'portrait',
            start_url: '/',
            scope: '/',
            icons: [
              { src: `${icons}/icon-192.png`, sizes: '192x192', type: 'image/png' },
              { src: `${icons}/icon-512.png`, sizes: '512x512', type: 'image/png' },
              { src: `${icons}/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          }),
        })
      }
    },
  }
}

export default defineConfig({
  // The version shown in Settings: package.json's, plus the commit Vercel
  // built from, so a screenshot says exactly which build someone is on.
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_BUILD__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7)),
  },
  plugins: [
    react(),
    paletteManifests(),
    VitePWA({
      registerType: 'prompt',
      // The manifests are paletteManifests' (one per theme), linked from index.html.
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Every theme's home-screen icons: the OS fetches them, the app never does.
        globIgnores: ['icons/**'],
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
