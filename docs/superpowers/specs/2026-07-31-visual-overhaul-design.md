# Expenger — Professional Visual Overhaul — Design Spec

Date: 2026-07-31
Status: Approved

## Problem

Expenger is functionally complete but reads as a prototype. Three compounding causes, all measured against the current codebase:

1. **No typographic identity.** The app runs on `system-ui` with a nearly flat scale. Page titles are `text-lg` (18px) — the same tier as a dashboard figure. There is no display tier, so nothing establishes hierarchy. Only two weights are used app-wide (`font-medium`, `font-semibold`).
2. **Almost no motion.** Five `transition` classes exist in the entire codebase; four are bare hover states. Modals mount via `if (!open) return null`, so they pop with no animation. Seven pages replace their entire content — heading and all — with the literal text `Loading…`, causing a full layout shift on every navigation.
3. **Visual drift.** The card treatment `rounded-xl border border-slate-200 bg-white p-4` is retyped **17 times across 4 diverging variants**. The `<select>` block is copy-pasted 5 times at 3 different heights. Identical Edit/Delete row actions are `text-sm` on Categories and `text-xs` on four other pages.

Separately, the branding is keyed to the wrong artwork: the current mark is a flat wallet rectangle drawn as a stand-in, not the real Expenger logo (a 3D-rendered wallet with steel-blue facets, fanned cards, and a gold compartment). The palette was derived from that stand-in.

## Outcome

A cohesive, professional PWA: real typography, a palette derived from the actual logo, purposeful motion on both desktop and phone, and one visual language instead of four.

## Prerequisite

The logo exists only as a conversation attachment and cannot be written to disk programmatically. **`public/logo.png` must be saved manually before the icon-generation step.** Every other phase proceeds without it.

## Decisions

| Area | Decision |
|---|---|
| Palette | Re-derived from the real logo; contrast-verified by computation |
| Font | Inter Variable, latin subset, self-hosted (not CDN) |
| Type scale | Five tiers, display through meta |
| Motion | CSS keyframes + two small hooks; **no animation library** |
| Logo | Chrome grows to fit the logo, rather than shrinking the logo to fit |
| Reduced motion | All animation disabled under `prefers-reduced-motion: reduce` |

### Palette

Sampled from the artwork, then verified with the WCAG relative-luminance formula:

| Token | Hex | Role | Measured |
|---|---|---|---|
| `navy-950` | `#0d1b2e` | Sidebar, chrome, deepest surface | 17.3:1 vs white |
| `navy-800` | `#1e3a5f` | Primary — buttons, links, active states | 11.5:1 both as bg and as text |
| `navy-600` | `#2d5a8a` | Hover on dark surfaces | 7.1:1 |
| `blue-500` | `#3d7ab5` | Focus rings, bright accents | 4.5:1 |
| `gold-400` | `#d8b878` | Active nav, gold fills | 9.6:1 with ink text |
| `gold-600` | `#b8934e` | Gold text on dark chrome | 6.0:1 on `navy-950` |

This is a functional improvement, not a lateral move. The current `gold #d4a13a` measures 2.75:1 on white — it fails as text on every surface and can only ever be a fill. The logo's softer gold clears 9.6:1 against dark text, making gold usable as a real UI color.

Semantic colors (`good`, `warn`, `warn-text`, `bad`) keep their current values. They are already contrast-tuned and carry meaning independent of brand.

### Typography

Inter Variable, subset to latin, self-hosted in `public/fonts/` as one woff2.

- **Self-hosted rather than Google CDN**: no third-party request, and it works offline — which matters for an installed PWA. The service worker's precache glob already includes `woff2`.
- **Tabular figures are the deciding factor.** The app uses `tabular-nums` in 14 places for money columns; Inter's tabular figures are properly drawn rather than synthesized by the browser.
- Preloaded in `index.html`, `font-display: swap` so text never blocks render.

Scale:

| Tier | Size | Use |
|---|---|---|
| Display | `text-4xl` / `text-3xl` | Dashboard hero figures, savings balance |
| Page title | `text-2xl` | Every `<h1>` (currently `text-lg`) |
| Card title | `text-base` | Every `<h2>` (currently `text-sm`) |
| Body | `text-sm` | Rows, labels, buttons |
| Meta | `text-xs` | Captions, eyebrow labels |

### Motion

**No animation library.** The production bundle already trips Vite's >500KB chunk warning; framer-motion (~50KB gzipped) to animate a dozen elements is the wrong trade. Everything is Tailwind `keyframes`/`animation` extends plus two hooks.

| Animation | Where | Mechanism |
|---|---|---|
| Slide-up (mobile) / fade+scale (desktop) | `Sheet`, `ConfirmDialog` | Keyframes + `useMountTransition` so exit animates before unmount |
| Spring open from bottom-right | Mobile sections menu | `scale` + `opacity`, transform-origin at the FAB |
| Scrim fade | Both overlays | `animate-fade-in` |
| Staggered rise-in | Dashboard cards, list rows | `animation-delay` by index, capped so long lists don't cascade |
| Count-up | Money figures | `useCountUp`, `requestAnimationFrame`, ~600ms |
| Width / arc easing | `BudgetBars`, `CategoryDonut` | CSS width transition; Recharts `animationDuration` |
| Shimmer | New `Skeleton` | Gradient sweep keyframe |
| Press feedback | `Button` | `active:scale-[0.98]` |

A single `prefers-reduced-motion: reduce` block in `index.css` disables all of it.

### Logo

The logo is a detailed 3D illustration. At the current 28px, the fanned cards, the `+`/`×` marks, and the facets are unreadable. The chrome adapts to the logo:

- **Sidebar** — taller brand lockup, logo at 44px with "Expenger" beneath.
- **Mobile app bar** — taller, logo at 36–40px.
- **Login** — hero treatment at ~120px.
- **Menu button** — keeps a glyph (☰ / ✕). The logo does not survive at 24px inside a 56px control, and a glyph is the correct affordance for a menu toggle regardless.
- **PWA icons** — regenerated from the real PNG on a `navy-950` backdrop (the source is transparent; maskable icons must be opaque), inset to the ~80% safe zone.

## Architecture

Three new primitives absorb the duplication, each with one responsibility:

- **`Card`** — the single card treatment. Replaces 17 hand-typed instances across 4 variants. Adopts the existing `shadow-card` token, which is currently defined but applied to zero cards.
- **`Skeleton`** — shimmer placeholder. Replaces the 7 `Loading…` early-returns, so page structure persists during load instead of collapsing.
- **`Select`** — the labeled select block, currently copy-pasted 5 times at 3 different heights (`py-2.5`, `py-2`, `py-1.5`).

Two new hooks, modeled on the existing `usePullToRefresh`:

- **`useMountTransition`** — keeps a component mounted through its exit animation, then unmounts.
- **`useCountUp`** — animates a number toward its target. Inserted at `Money.tsx`, which already wraps every currency figure in the app — one insertion point covers all of them.

## Phases

Each leaves the app working and shippable.

1. **Foundations** — Inter self-hosted and preloaded; `tailwind.config.js` gains `fontFamily`, the type scale, the palette, and all motion tokens; `index.css` gains `@font-face` and the reduced-motion block.
2. **Primitives** — `Card`, `Skeleton`, `Select`; `Button` gains press feedback and a size prop.
3. **Shell & logo** — `AppShell` brand areas resized; `LoginPage` hero; icons regenerated from the real PNG; favicon replaced.
4. **Motion** — both hooks; wire `Sheet`, `ConfirmDialog`, menu, scrim, card stagger, button press.
5. **Dashboard** — `SummaryCard` gains a genuine hero (its six figures are currently all `text-lg`, so nothing leads); count-up on money; `CategoryDonut` gains a center total in its empty 58% hole plus a themed tooltip (currently the default Recharts white box); `BudgetBars` width transitions.
6. **Consistency sweep** — skeletons replace all `Loading…`; unify page-header pattern, row-action sizes, card gaps, swatch sizes, footnote placement; add missing `role="status"`/`role="alert"`; add error branches to the three pages lacking them.

## Testing

No new automated test suites. The existing 235 Vitest tests and 70 pgTAP assertions must keep passing.

**Two existing tests will need updating** — as maintenance for intentional behavior changes, never by weakening assertions:

- `DashboardPage.test.tsx` asserts the literal `Loading…` text, which becomes a skeleton.
- `AppShell.test.tsx` asserts the menu is absent immediately after close; the exit animation delays unmount, so it needs `waitFor`.

Any other failing test is a regression to fix, not an assertion to relax.

## Verification

- `npx tsc -b` clean; `npm run test` at 235; `npm run build` succeeds with the font precached.
- Browser pass at 375px and 1280px: animations run, nothing janks, the logo is crisp at every size.
- OS "Reduce Motion" toggled: all animation stops.
- Lighthouse accessibility ≥ current score.
- PWA installed on a phone: icon is the real logo, splash uses navy, nothing cropped.

## Out of scope

Dark mode, route/month transition animations, a second display typeface, any animation library, and restructuring the dashboard into a multi-column grid.
