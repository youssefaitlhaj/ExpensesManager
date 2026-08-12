# Running Expenger Locally

## Prerequisites

- **Node.js 20+** (matches CI)
- **npm**
- **Supabase CLI** — only needed if you want a local database instead of pointing at a hosted Supabase project. Install via `brew install supabase/tap/supabase` or see the [Supabase CLI docs](https://supabase.com/docs/guides/local-development/cli/getting-started).
- **Docker** — required by the Supabase CLI to run Postgres locally.

## 1. Install dependencies

```bash
npm install
```

## 2. Configure environment variables

Copy the example env file and fill in your Supabase project credentials:

```bash
cp .env.example .env
```

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

You have two options here:

- **Use a hosted Supabase project** — grab the URL and anon key from your project's Settings → API page.
- **Use a local Supabase stack** (recommended for development, since migrations live in `supabase/migrations`):

  ```bash
  supabase start
  ```

  This spins up local Postgres, Auth, and the API on Docker. When it finishes, it prints a `API URL` and `anon key` — put those in `.env`. It also applies the SQL migrations in `supabase/migrations` automatically.

## 3. Start the dev server

```bash
npm run dev
```

Vite will print a local URL (typically `http://localhost:5173`).

## Other useful commands

| Command | Purpose |
|---|---|
| `npm run build` | Type-check (`tsc -b`) and build for production |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run oxlint |
| `npm test` | Run the test suite once (Vitest) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:db` | Run Supabase's pgTAP database tests (`supabase/tests`) — requires `supabase start` |

## Notes

- This is a Vite + React 19 + TypeScript app styled with Tailwind CSS, backed by Supabase (Postgres + Auth).
- If you change files under `supabase/migrations`, restart with `supabase db reset` to re-apply them locally.
- CI (`.github/workflows/ci.yml`) runs `tsc -b`, `npm run test`, and `npm run build` on Node 20 — match that if something works locally but fails in CI.
