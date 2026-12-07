/**
 * The colour themes, and where each one's home-screen icons and web manifest
 * are served. Free of React so vite.config.ts can import it to write the
 * manifests; brand/generate-icons.py writes the icons; index.html repeats the
 * lookup inline before first paint.
 */
export const PALETTES = ['evergreen', 'navy', 'graphite', 'ledger'] as const
export type Palette = (typeof PALETTES)[number]

export function paletteAssets(p: Palette) {
  const icons = `/icons/${p}`
  return {
    // Evergreen keeps the original manifest URL, so phones that installed the
    // app before icons followed the theme still pick up its updates.
    manifest: p === 'evergreen' ? '/manifest.webmanifest' : `/manifest-${p}.webmanifest`,
    icons,
    favicon: `${icons}/favicon.png`,
    appleTouchIcon: `${icons}/apple-touch-icon.png`,
  }
}
