# AGENTS.md - frontend

Guidelines for agents working on the React frontend of the RLabZ CTF platform.
Read the repo root `AGENTS.md` and `.continuity/PROGRESS.md` first.

## What this app is

The participant- and admin-facing UI of the CTF platform (React 19 + Vite +
Tailwind + shadcn-style components). It talks to the FastAPI backend at
`/api`, which owns identity, challenges, scoring and proxies to the Nexus
engine and Judge0. The next event is Euphoria (29-30 January 2027, 200+
participants), served on a LAN.

## How it is served (this is the one that bites)

- In the running deployment the `rlabz-frontend` container **bind-mounts the
  host directory `frontend/dist` read-only over `/usr/share/nginx/html`**. It
  serves the last local `npm run build` output, NOT the bundle inside the
  Docker image.
- So after any UI change: `npm run build` in `frontend/` (from the branch you
  mean to deploy), then hard-refresh the browser. Rebuilding the Docker image
  alone is not enough.
- `dist/` is gitignored. Never edit or commit it.
- nginx config: `frontend/default.conf.template` (proxies `/api` to the
  backend). The dev server (`npm run dev`) does not need it.

## Commands

```bash
npm run dev          # Vite dev server (hot reload) - use this while developing
npm run build        # what the deployed container actually serves
npm run lint         # eslint (may be noisy)
npx tsc --noEmit     # type check (see the pre-existing errors note below)
```

The backend API URL comes from `VITE_BACKEND_URL` (empty in the container
build, so requests are relative and go through nginx). `API` and `toast` are
exported from `src/App.tsx`; an axios interceptor there adds the auth token
from `localStorage`.

## Layout and conventions

- `src/pages/` participant pages (`Challenges.tsx`, `ChallengeDetail.tsx`,
  `VPNAccess.tsx`, ...), `src/pages/admin/` admin pages under `/admin`.
- `src/components/` shared components, `src/components/ui/` shadcn primitives.
- `src/lib/` helpers (`utils.ts` with `cn()`, `markdown.ts`).
- Styling is Tailwind. Design tokens live in `DESIGN.md` at the repo root -
  follow them instead of inventing colors. Icons are Material Symbols via
  `@/components/MaterialIcons` (lucide was removed app-wide).
- Challenge descriptions are Markdown. Render them with
  `renderMarkdown()` from `@/lib/markdown` and give the container the
  `markdown-body` class (see `src/index.css`), never raw text.
- Keep the default UI working: the Euphoria theme should be additive
  (flag/tokens), not a destructive rewrite of every page.

## Known traps

- `src/components/ui/switch.tsx` is an untyped `forwardRef`; using
  `<Switch checked onCheckedChange>` fails `tsc`. Fix its prop types or use a
  plain `<button role="switch">`.
- The project has ~300 pre-existing `tsc` errors (e.g. `Alert` typing in
  ChallengeDetail). Don't try to fix them all - check that YOUR files are
  clean: `npx tsc --noEmit 2>&1 | grep <your-file>`.
- Participant devices are mostly phones/laptops over WiFi: keep pages
  responsive and don't assume a desktop.
- Don't change backend files. `addition-spec.md` is frozen;
  `backend/judge_service.py` and `docker-compose.judge0.yml` are stable and
  need a DECISIONS entry if ever touched.

## Git

- Branch from `main`, one PR per change, never push to `main` directly.
- Conventional commits (`feat(ui): ...`, `fix(admin): ...`).
- Before handing off: `npm run build` passes, `tsc` clean for touched files,
  and the PR description says what was verified in the browser.
