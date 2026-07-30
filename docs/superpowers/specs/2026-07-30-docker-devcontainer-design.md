# Docker Dev Container — Design Spec

Date: 2026-07-30
Status: Approved

## Problem

The project's toolchain (Node, npm, ~700 packages) currently has to be installed by hand on every
machine you work from, and picking the project back up on a different laptop means running
`npm install` again and setting up Claude Code from scratch. The goal is a portable dev
environment: clone the repo on any laptop, start one container, and have a working shell with
dependencies and Claude Code already in place — no reinstall step.

## Decisions

| Area | Decision |
|---|---|
| What travels in the container | Toolchain only (Node, npm, dependencies, Claude Code CLI) — not the source code |
| Source code | Stays in the git repo; bind-mounted into the container at runtime |
| Local Supabase (Postgres, Auth, etc.) | Unchanged — keeps running on the host via `npx supabase start`, using that machine's own Docker |
| Claude Code | Baked into the image, ready to run on first `docker compose up` |
| Image distribution | Rebuild from the Dockerfile on each machine (`docker compose build`) — no registry, no image transfer |

### Out of scope

Containerizing Supabase/Postgres itself, a production build/deploy image (this is a dev-only
convenience layer), CI use of this container (CI already runs its own steps directly), and Docker
socket passthrough for driving host Docker from inside the container.

## Architecture

```
Host laptop (any OS with Docker Desktop)
  ├── Supabase CLI + its own Docker containers   → unchanged, runs directly on the host
  │     (Postgres, GoTrue, PostgREST, Studio, ...)
  └── Project repo (git-cloned)
        ├── Dockerfile            → Node + npm ci (once, at build time) + Claude Code CLI
        ├── docker-compose.yml    → bind-mounts the repo in, publishes the dev server port
        └── .dockerignore
              ↓ docker compose up
        Dev container
          ├── /app                → bind-mounted project source (edit here or via Claude Code)
          ├── /app/node_modules   → dedicated volume, NOT the bind mount — preserves what was
          │                          baked into the image at build time
          └── Claude Code CLI     → reaches out over the network to Supabase on the host
```

The only cross-boundary detail: **`127.0.0.1` means something different inside a container.**
Today the app talks to Supabase at `http://127.0.0.1:54321`, which resolves to the app's own host
machine. Inside the dev container, that same address would resolve to the *container*, not the
laptop running Supabase — so it would silently fail to connect. Docker provides a fixed DNS name,
`host.docker.internal`, that always points at the host machine regardless of which laptop you're
on. `docker-compose.yml` sets `VITE_SUPABASE_URL=http://host.docker.internal:54321` and
`VITE_SUPABASE_ANON_KEY` (the fixed, non-secret local Supabase CLI anon key) as environment
variables on the container — Vite's env loading gives real environment variables precedence over
whatever is in the mounted `.env` file, so this overrides cleanly with no edits to `.env` itself,
and `.env` keeps working unchanged for anyone running the app directly on the host.

Docker Desktop resolves `host.docker.internal` automatically on macOS and Windows. On Linux it
does not by default, so the compose file adds `extra_hosts: ["host.docker.internal:host-gateway"]`
to make this portable to any of the three.

## Components

- **`Dockerfile`** — a slim Debian-based Node image, `node:22-slim` (the current Node LTS; this
  project's dependencies have no requirement on a newer major version, and 22 is a stable, widely
  available tag — bump it later if a project dependency ever needs a newer Node). Copies
  `package.json`/`package-lock.json` first and runs `npm ci` as its own
  layer (so dependency installs are cached and only re-run when the lockfile changes), then
  installs the Claude Code CLI. Runs as a non-root user. Does not copy the rest of the source —
  that arrives via the bind mount at container start, so editing files never requires a rebuild.
- **`docker-compose.yml`** — one `app` service: builds from the Dockerfile, bind-mounts the repo
  root to `/app`, adds a dedicated (non-bind-mount) volume for `/app/node_modules` so the image's
  baked-in dependencies aren't shadowed by the host's own (likely absent or stale)
  `node_modules`, publishes `5173` for the Vite dev server, sets the Supabase env overrides
  described above, adds the Linux `host.docker.internal` mapping, and mounts a named volume for
  Claude Code's own config directory so its login/session state survives a container restart —
  though on a genuinely new laptop with a different account, logging in there once is expected,
  not something Docker can skip.
- **`.dockerignore`** — excludes `node_modules`, `dist`, `.git`, `.superpowers`, so the build
  context stays small and a stale local `node_modules` can never leak into the image by accident.
- **README addition** — a short "Docker dev environment" section: install Docker Desktop, run
  `npx supabase start` on the host as usual, then `docker compose up -d --build` and
  `docker compose exec app bash` for a ready shell with `npm` and `claude` both available.

## Data flow

Source code lives on the host filesystem, edited by whichever tool you use (an editor on the host,
or Claude Code running inside the container — both see the same bind-mounted files, so there is
no sync step). `npm run dev`/`test`/`build` all execute inside the container against its own
`node_modules`, installed once at image build time and never reinstalled by hand. The dev server
process inside the container reaches Supabase over the network via `host.docker.internal`, hitting
the same local Supabase stack that Docker Desktop runs directly on the host, exactly as it does
today for anyone not using the container at all.

## Error handling

- A lockfile drift or install failure fails the `docker build` step loudly, before any container
  starts — never a silent partial install.
- If Supabase isn't running on the host when the container starts, requests from inside the
  container fail exactly the same way they do today when run directly on the host (connection
  refused / failed to fetch) — no new failure mode, same recovery (`npx supabase start` on the
  host).

## Testing / Verification

- Build the image on this machine first: `docker compose build`.
- Start it and get a shell: `docker compose up -d && docker compose exec app bash`.
- Inside the container: `npm run test` (214+ tests) should pass standalone, proving the toolchain
  is self-sufficient.
- With `npx supabase start` already running on the host, `npm run dev` inside the container and
  loading `http://localhost:5173` from the host browser should reach the app, and the app should
  successfully reach Supabase via `host.docker.internal` — confirmed by signing in or checking the
  browser network tab for a successful (not failed) request to the Supabase API.
- Confirm editing a file from the host (outside the container) is immediately visible inside the
  container's bind-mounted `/app`, and vice versa.
