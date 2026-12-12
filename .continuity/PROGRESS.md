# Progress

_Rewrite this file each session. Don't let it grow forever._

## Last known state

2026-12-12 (latest): dashboard reworked - animated M3E progress ring and
category bars, count-up stats, Pro Access card removed, Skill Matrix wrapped in
`M3eCard`. Fonts are self-hosted Google Sans / Source Code Pro. The admin
challenge editor is an `M3eDialog` (720px, `M3eSwitch`, sticky actions, save
progress bar) and feature flags use an M3E list with `M3eBadge`/`M3eIconButton`.
The challenge page's pod TTL is now a circular liquid ring (elapsed 0->100%,
wave animation from 25%, extend pushes it back) with M3E Stop/Extend buttons.

2026-12-12 (later session): the app now runs on self-hosted `Google Sans` and
`Source Code Pro` (variable fonts in `frontend/public/fonts`, `src/styles/fonts.css`;
Inter/JetBrains Mono removed). The nav rail toggle is aligned with the nav icon
column (`pl-[38px]`, horizontal nav items), Material Symbols are bundled locally,
and the admin area is on M3E: feature flags render as an M3E list with
`M3eBadge`/`M3eIconButton`, and the challenge editor is an `M3eDialog`
(860px wide, `M3eSwitch` toggles, sticky action bar, `M3eLinearProgressIndicator`
while saving).

2026-12-12 (this machine): Euphoria event theme foundation landed on
`feat/euphoria-doomsday-theme` (commits 2e9bd8c, c02df69, plus the M3E page
pass). `@m3e/web`, `@m3e/react` and `@m3e/icons` are installed;
`<M3eTheme color="#22C55E" scheme="dark" variant="fidelity" motion="expressive">`
wraps the app in `main.tsx`; the M3 color roles are bridged onto the legacy
`--bg-primary`/`--text-primary` and shadcn HSL tokens (with static fallbacks,
because the theme variables only exist inside the theme subtree - `body` and
portals are outside it). The forced light theme in `App.tsx` is gone, and the
unused `ThemeToggle` component was deleted. `Layout.tsx` now uses
`M3eNavRail`/`M3eNavItem`; `Dashboard.tsx` uses `M3eCard` and
`M3eLinearProgressIndicator` for the stat row, global progress and category
bars. Loading states in App/Dashboard/Leaderboard/PublicProfile/ChallengeDetail
now use the shared M3E `Loading`/`LoadingScreen`, and the challenge pod TTL
renders an M3E progress bar that grows when the TTL is extended. The admin
area is migrated too: `AdminLayout` uses `M3eNavRail`/`M3eNavItem`, and every
admin page's spinners use the shared `Loading`/`InlineLoading` (no
`animate-spin` left under `pages/admin`). The participant pages and components
follow: every loading spinner in App, Challenges, ChallengeDetail, Dashboard,
Leaderboard, LoginPage, Profile, PublicProfile, ResetPasswordPage, VPNAccess
and CodingArenaView now uses `Loading`/`InlineLoading` or `LoadingScreen` (the
landing Hero's decorative `animate-spin-slow` is not a loader and stays).
Component migration continues on top of the loaders: Challenges now uses
`M3eCard`, `M3eFilterChipSet`/`M3eFilterChip` for the category filters and
`M3eBadge`, and Profile's skill bars use `M3eLinearProgressIndicator`.
PublicProfile's panels (header, activity, achievements, skill breakdown) and
VPNAccess's Network Topology card and FAQ list are `M3eCard` too, with the
public profile's skill bars on `M3eLinearProgressIndicator`.
Teams frontend (contract: `teams-api-contract.md`, backend PR #25) is in:
`/team` gate page (`TeamGate.tsx`) and admin Teams screen (`admin/AdminTeams.tsx`)
built with `M3eCard`/`M3eButton`/`M3eBadge`/`M3eDialog`, a global
`participantRoute` guard in `App.tsx` (team-less participants are redirected
before any CTF route renders), and a Teams item in the admin nav rail.
Verified end-to-end against a rebuilt backend: team gate 403 on CTF routes,
join by code (trim + uppercase), 409 duplicate join, 404 invalid code, admin
list/create/rename/regenerate/resize/remove-member/add-member/delete, and 400
when resizing below the member count; smoke-test users and team were removed
afterwards. The frontend container now serves the built bundle.
Navigation chrome reworked for Euphoria: the participant and admin shells use a
collapsible M3E nav rail (272px expanded / 96px compact) with the page content
in a large curved panel, the profile + sign-out cluster moved to the top right,
and the background replaced with Expressive lime/sky/mustard shapes. Icons
migrate to Material Symbols from the bundled variable font (`Icon.tsx`,
`styles/material-symbols.css`, `public/fonts/`); the 10.8 MB variable font is
committed as-is and should be subset before the event. Dashboard is the first
page fully converted to `Icon` (Material Symbols) with its rank chip as an
`M3eBadge` coloured through the badge CSS custom properties. Challenges follows:
its category icon map now resolves Material Symbols names through `Icon`.
Rail polish: the logo is hidden for now, the rail width is driven through the
M3E custom properties so labels no longer clip, transitions run at 200 ms with
the M3 emphasis curve, the content panel dropped its large backdrop blur, and
the blurred background fields no longer animate (they repainted every frame and
made the rail feel laggy). `Skeleton` wraps `m3e-skeleton` and the Dashboard
loading state now shows a skeleton layout. Material Symbols also replaced Lucide
on Leaderboard, Profile, PublicProfile, VPNAccess, TeamGate, AdminDashboard,
AdminTeams, AdminCategories, AdminSubmissions and AdminActiveSessions. The
collapse toggle now sits at the top-left of the rail (matching the reference),
the decorative squiggle was dropped from the background, and ChallengeDetail's
answer/flag inputs use `m3e-form-field` with `M3eButton` submit buttons.
Challenges was restyled on M3E too: difficulty, category, tag and docker labels
are `M3eBadge`s with tonal colours, and the status/difficulty/type filters are
`m3e-filter-chip-set`s. The rail toggle was nudged to share the nav icon column.
Verified: `npm run build` passes, `tsc` clean on both touched files.
Bundle 1803 -> 2001 kB (+47 kB gzip) - tree-shaking still owed. Theme is now
WHITE (`scheme="light"`, `data-theme="light"`, no dark class; verified in the
browser: body #f3fcef, text #161d16, accent #006e2f; D-013). Remaining:
per-page checks for hardcoded dark classes (landing page rework deferred).
Plan at `.hermes/plans/2026-12-12_101500-euphoria-doomsday-ui.md`. Next:
participant pages; the swatch lab at `frontend/lab.html` is temporary and must
be removed before the PR.

2026-12-06 (this machine), latest: challenge descriptions now render as
markdown in ChallengeDetail (shared lib/markdown.ts, PR #19). The Linux
challenge was split: "Anthem" and "Server log" are separate challenges with
their artifacts, and the old "Linux warmup" was renamed "Super secret image"
(it keeps the image + question). All flags verified through the API.

2026-12-06 (this machine), later: the CSTAR intro CTF content is seeded in the
local app DB (4 categories: Cryptography, Steganography, Linux, Web; 5
challenges: "Decode the following" 2 flags, "Kannam", "Linux warmup" 3 flags,
"Staff Portal" and "Notice Board" as web pods on ports 8000/8001). Web images
`localhost:5000/ctf-challenges/cstar-web-idor|notice:latest` are pushed to the
VM registry; both pods spawned, served and were stopped during verification.
All flags verified through `/submit` and `/submit-question` (correct accepted,
wrong rejected). Capacity warning for the Tuesday session (70-90 students):
nexus-vm has only ~3.3 GB RAM / 6 vCPU, and the namespace LimitRange gives each
pod a 128Mi request, so roughly 15-20 concurrent challenge pods fit - not
70-90. Judge0 runs on the Fedora host (24 GB), which is fine. Next step is
deciding whether to raise the VM's RAM (host has 24 GB) or split the load.

2026-12-06 (this machine): PR #13, #14, #15, #16 merged; `main` has the admin
infra page, live-state polling, the image-library honesty fix and the Java
judge fix. Java now runs under isolate: JVM caps live in Judge0's language 62
commands (`deploy/judge0-java-memory.sql`) and `judge_service` floors Java at
512 MB sandbox memory (D-010, D-011). Verified live: both sample cases of the
Reverse Integer solution Accepted (~100 ms each). The VM registry is reachable
from the host/Fedora backend (`GHCR_USERNAME=192.168.122.125:5000`; the VM has
`nexus-registry-expose.service` for the FORWARD accept rule). Event-testing
gotchas are logged in Jotter (tags `event-testing`, #21-#25, #29).

## Handoff 2026-12-04 (read this first)

- Branch: `fix/coding-arena-results`, PR #13 (open, unmerged). Everything is
  committed and pushed.
- Done this session:
  - Admin infra page at `/admin/infra`
    (`frontend/src/pages/admin/AdminInfra.tsx`, route in `App.tsx`, menu entry
    in `AdminLayout.tsx`): runtime config editor (PUTs only changed fields),
    ResourceQuota hard-limit editing (blank value removes a key), LimitRange
    defaults (empty fields omitted), reconcile trigger, read-only
    pods/nodes/network-policies tables. Namespace comes from the engine.
  - UX fixes after live testing: environment image is now a datalist fed by
    the images present on the cluster nodes (new engine endpoint
    `GET /api/v1/admin/cluster/images`, branch `feat/cluster-images-api` in
    `nexus-framework`, deployed to `nexus-vm`); pods/nodes/policies poll every
    10s so the page never shows a pod that is gone; completed pods are hidden
    behind a "Show completed" toggle.
  - TTL fix: `backend/server.py` no longer hardcodes `ttl_minutes: 60` when
    spawning a challenge lab, so the engine's `default_ttl_minutes` (set from
    the admin page) actually applies to new sessions. Existing sessions keep
    their old TTL.
  - Frontend/backend containers rebuilt and restarted; backend suite 25
    passed. `nexus-vm` runs the current engine build (old binary backed up at
    `/usr/local/bin/nexus-engine.bak-20261203193317`).
- Not yet done: the fixes themselves have not been clicked through in the
  browser by the user yet.

## Next up

1. Log in as admin, open `/admin/infra`, and exercise config save, quota save,
   limitrange save and reconcile against `nexus-vm`.
2. Rebuild `backend` & `frontend` from this branch and run
   `deploy/e2e-verify.sh` + admin API smoke tests.
3. Event-theme UI/UX rewrite for Euphoria (`frontend/`), including the
   `10.8.0.0/22` topology display in `VPNAccess.tsx`.

## Open questions / blockers

- Real event host specs and Judge0 placement (same host vs. separate) are
  still open in `~/nexus-private/plan/nexus-euphoria-event-plan.md`.
- `nexus-vm` now runs engine `main`; if a specific build is needed again,
  rebuild and redeploy there (sudo is passwordless on the VM).
- Fedora host `postgresql.service` binds `:5432` on boot
  (`sudo ports kill 5432` before `docker compose up -d`).
- Local stack commands: `docker compose up -d`; backend must be rebuilt after
  `server.py` changes (`docker compose build backend && docker compose up -d backend`);
  frontend after UI changes (`docker compose build frontend && docker compose up -d frontend`).

## Noticed, not touched

- `inspire/` is untracked in the repo root (user's files).
- Project-wide `tsc` has ~327 pre-existing errors (e.g. `Alert` typing in
  ChallengeDetail); the new admin files are clean.
- Known UI-only issues left for the redesign: detail modal treats
  `solved_challenges` as a list while the API returns a count; lower-case role
  comparisons in AdminUsers.

## Don't redo

- Don't use `components/ui/switch.tsx` in typed code: it is an untyped
  `forwardRef`, so `<Switch checked onCheckedChange>` fails `tsc`. AdminInfra
  uses a plain `<button role="switch">` instead.
- Don't send empty strings to `PUT /cluster/limitrange/{name}`: the engine
  parses every received field as a quantity and returns 400. Omit empty fields.
- Don't hardcode `ttl_minutes` when the web backend spawns a session: the
  engine owns the default (`default_ttl_minutes`, editable at `/admin/infra`),
  and a hardcoded value silently overrides the admin setting.
- Don't rebuild only the frontend Docker image after a UI change: the
  running container bind-mounts `frontend/dist` from the host, so it serves
  the last local `npm run build` output, not the image's bundle. Run
  `npm run build` in `frontend/` (from current `main`) or the browser keeps
  showing the old bundle.
- Don't assume the nexus-vm engine has the capacity endpoints: it only does
  since this session's deploy. Check `GET /api/v1/admin/cluster/quotas` first.

## Private share (not in git)

This repo has no runtime secrets. Deployment env, database dumps and the event
plan live in `~/nexus-private/` (chmod 700), referenced from there rather than
committed. On another machine, mount or symlink that directory before running
anything that needs credentials.
