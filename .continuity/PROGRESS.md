# Progress

_Rewrite this file each session. Don't let it grow forever._

## Retest when back on the nodes

- Rebuild backend container, double-click Start Instance -> exactly ONE session (I-001, commit 93acd0e).
- `npm run build` frontend, then browser-check: copy button on plain http (I-003), terminal Ctrl+Shift+V paste (I-005), artifact shows original filename incl. the startup migration of old files (I-004).

## Last known state

- 2026-12-18: double-spawn race fixed in the backend (I-001) - a nexus_usage claim row (unique partial index on user_id+challenge_id WHERE status IN ('running','starting')) is taken before the engine spawn, so two clicks on different uvicorn workers can no longer create two pods; stale claims expire after 4 minutes and pre-index duplicate rows are deduped on first claim. SQL verified against a scratch Postgres; live retest pending (nodes unreachable from the current location). The repo's open bugs now live in `.continuity/ISSUES.md` (I-001..I-006) - check it before starting work.

- 2026-12-14 (latest): Nexus Engine page retired. Its Settings tab was already duplicated by Infrastructure's Runtime Config (same engine limits, plus reconciler/pause/image fields), its Billing tab only read the legacy `nexus_usage` history, and its session history had moved to Infrastructure. The one thing only it owned - orphan cleanup for engine sessions whose pod no longer exists - was merged into the Session History card on Infrastructure (`GET /api/admin/nexus/sessions`, filter `is_orphaned`, DELETE each; a warning button appears only when orphans exist). `AdminNexus.tsx` and `BillingTab.tsx` deleted, the sidebar entry removed, and `/admin/nexus` now redirects to `/admin/infra`. The VPN & Network tab (the only WireGuard peer UI) was dropped on the user's call - peers are CLI-only from now on. Verified in the browser: infra renders Runtime Config + history, no Nexus nav item, `/admin/nexus` lands on `/admin/infra`, and the orphan button (tested with a temporary forced count) sits on the history card's action row in warning colour. Also this session: the main content panel in `Layout.tsx` and `AdminLayout.tsx` lost its hairline border for a three-layer depth shadow, and the leaderboard podium is now gold/silver/bronze (`#D4AF37` / `#9CA3AF` / `#B08D57`) instead of two amber tones.

- 2026-12-13 (landing session): Euphoria landing rebuilt in the Locomotive style - full-bleed green hero with a 10-shape M3E field on `data-scroll` parallax, headline sliding in on load, meta strip at the top (RLabZ | date + place | (c) 2027), supporting copy brightening word by word on scroll; a pinned phrase cascade (Every team / gets a real lab / a live scoreboard / and two days / to prove it) that steps right from the left edge and reveals slowly; Features as a seamless looping 3-up row of white-on-green cards; a full-bleed green CTA with a dim-to-bright message; white footer with shapes. Navbar, terminal preview, How it works and FAQ removed. Also in this session: the missing `GET /api/admin/submissions` endpoint, the leaderboard endpoints restored from `feat/teams`, Google Sans Code as the mono face, and the Nexus nmap file-capability fix (D-034 in nexus-framework).

- 2026-12-13 (latest): session history moved from the Nexus Engine page to Infrastructure, backed by a new accurate API. `GET /api/admin/nexus/session-history` folds the engine's telemetry export into one row per session, persists it in `nexus_session_history` (monotonic upsert: durations never shrink, ended sessions keep their final duration), resolves users, and serves paginated rows + summary + 7-day breakdown; `.../session-history/export` returns the same data as CSV. A session only accrues time while the engine lists it as live; one that vanished without an end event is flagged `incomplete` instead of growing every time the page opens. Cost is still computed server-side (`duration_hours x NEXUS_SESSION_COST_PER_HOUR`, default 0.0346) but hidden in the UI: everything runs locally, so the history card shows Sessions/Hours/Users/Running only and the table has no cost column. The Nexus page's History tab and Export button were removed (Overview still uses the old session-report for its chart); Infrastructure owns the history card - full width below the workloads grid, status filter, pagination, CSV export, and its own vertical scrollbar (max-h 520px). SectionHeader needed `!flex-row`: the base `flex-col` was winning over `flex-row` in the compiled CSS, stacking titles above their actions. Verified live: 74 sessions, stable across repeated calls, CSV export working. Follow-up bug: `/api/docker/challenge-session/{id}` trusted its own `nexus_usage` row and only checked the engine for 404, so a session the engine reported as `failed` (pod gone after a k3s restart) still rendered as a running lab with countdown and Stop/Extend. Fixed: a 200 from the engine now inspects `status`; terminal statuses close the DB row and return `{status: failed|terminated|expired|stopped}`, and the history aggregator likewise reports engine-dead sessions as failed/incomplete instead of running. Verified: challenge-session now returns `{status: failed}`, attackbox `none`, history running 0 / failed 3. Also explained the two logouts in a minute: the backend was recreated twice in that window and JWTs are signed with `JWT_SECRET` from the environment, so tokens issued by the previous process stopped validating; the frontend clears the token on the first 401. The current container takes `JWT_SECRET` from `.env`, so restarts through `docker compose` keep tokens valid.

- 2026-12-13 (latest): landing page sixth pass: carousel loops seamlessly (doubled list, scrollLeft normalised, Lenis easing, no focus ring on click, 3-up row), card text white; hero meta row full-bleed (RLabZ | date + place | (c) 2027) and supporting copy reveals word by word on scroll; tagline cascade starts at the left edge, steps 17% per line and reveals slowly across the pinned scroll; CTA message black; landing buttons have no hover state layer; footer white without the self-hosted line.

- 2026-12-13 (earlier): landing page fifth pass: carousel loops seamlessly (list rendered twice, scrollLeft normalised, Lenis easing), card text white; hero meta strip rearranged (RLabZ left, date + place centred, © 2027 right) and the outlined CTA is white; tagline reveal is now a phrase cascade (Every team / gets a real lab / a live scoreboard / and two days / to prove it) that steps right and lights up line by line; footer back on white without the self-hosted line.

- 2026-12-13 (earlier): landing page fourth pass: hero description reveals word by word on scroll (white text, headline static), meta strip bright at the very top, 10 M3E shapes with stronger drift, tagline section back to the sentence reveal at display size, carousel loops every ~1.6s with compact 3-up cards, CTA is a full-bleed green panel with a big dim-to-bright message ("See you in the arena."), footer back on white with shapes.

- 2026-12-13 (earlier): landing page third pass: meta strip pinned to the very top at full strength, supporting text reaches full brightness in the first scroll step, Features carousel switched to the 3-up multi-browse layout with visible item content, wordmark wall now cascades from the top left with a staggered per-row reveal, How it works and FAQ removed, CTA rebuilt with shapes, footer shapes, 4px progress line.

- 2026-12-13 (earlier): landing page second pass: hero terminal + scoreboard chip removed (green field, headline, entry points under it, white supporting text that brightens within the first scroll step), giant repeated Euphoria wordmark wall replacing the tagline reveal, Features as an auto-advancing M3E hero carousel, How it works + FAQ removed, CTA rebuilt as a green panel with M3E shapes, footer shapes, 4px scroll progress line.

- 2026-12-13 (earlier): landing page polish: navbar removed from the landing, hero supporting text (meta strip, paragraph, facts) in white and dimmed on load, brightening with scroll while the headline stays static, more M3E shapes in the hero field, scroll progress hairline thickened to 4px, M3E shape accents + reveal-on-view headers on Features / How it works / FAQ, green footer.

- 2026-12-13 (earlier): landing page restyled toward the Locomotive look: full-bleed green hero with M3E shapes riding the scroll, giant editorial headline, entry points under the headline, terminal preview removed, slim navbar (brand + Log in / Join Euphoria only), green footer, M3E shape accents with in-view reveals on the Features / How it works / FAQ sections, tagline reveal starts as soon as it enters the viewport.

- 2026-12-13 (earlier): landing page now runs on Locomotive Scroll v5 (Lenis-based) with data-scroll parallax on the hero fields, a pinned word-by-word tagline reveal (TaglineReveal) and a scroll progress hairline (ScrollProgress). Verified in the browser: parallax translate changes with scroll, tagline words go 0.22 -> 1 opacity, progress bar tracks 0 -> 0.37 at ~54%.

- 2026-12-13 (earlier): VPNAccess CLI guide restyled in the Antigravity language (large heading with a WireGuard pill, M3E filter chips for the platform switch, Google Sans Code in the command block, highlighted <username> tokens). Google Sans Code (static TTFs in public/fonts) replaces the TEMP Source Code Pro alias and is the tailwind mono family. Leaderboard endpoints restored on this branch (they lived only on feat/teams) and the admin Submissions endpoint added - both verified live. Landing page redesigned by the other frontend agent (fc505ca).

- 2026-12-13 (earlier): landing page redesigned - hero on the light surface with a terminal preview, feature grid, challenge tracks, how-it-works steps, FAQ and CTA; light footer; dashboard stat row equalized; new RLabZ logo asset. Previously: added the missing `GET /api/admin/submissions` endpoint (admin Submissions page previously failed to load). It reads `ctf_public_progress` joined to `users`/`ctf_public_challenges`, supports `limit` and `solved_only`, requires admin. Verified end-to-end on a temporary local instance (200 with real rows, 403 unauthenticated) - the root-owned backend still needs a restart to serve it. Landing polish on `feat/teams-ui`: full-bleed hero/footer, floating navbar, richer shape backdrop, M3E login fields.

- 2026-12-13 (earlier): ChallengeDetail redesigned on M3E (hero header, lab card, artifacts, tasks, uniform flag row) with a black terminal (`#09090b`) labelled `euphoria-webshell`; terminal stays closed after the user closes it. Account pill aligned to the panel content margin in both layouts. Dashboard fits one screen. Category icons come from Material Symbols on the categories admin, challenge cards/filters and dashboard deployments. Cumulative scores chart tries `/leaderboard/cumulative`, falls back to a step series from `/leaderboard/teams`, and hides while the board is frozen - frozen scoreboards also hide every detail on the Leaderboard page. Local DB seeded to 42 teams for load testing (cleanup in `~/.hermes/cache/scratch/seed_load.sql`). Co-author trailers hook opted in in this clone only.

- 2026-12-13 (sweep): source scan is clean - 0 legacy gray/zinc/slate/neutral classes and 0 lucide imports outside the in-flight ChallengeDetail rewrite. Browser audits: admin routes, Dashboard/Challenges/Leaderboard/Profile/VPNAccess, /access, challenge detail (before the collision) and the marketing pages (/, /pricing, /contact, /careers, /community, /blog, /about) all report 0 legacy classes and 0 lucide SVGs. ChallengeDetail.tsx is being rewritten by the other frontend agent; re-audit it after their commit.

- 2026-12-13 (later): ChallengeDetail migrated to M3E surface tokens (browser audit 31 -> 0 legacy classes); sonner replaced by the M3E snackbar (`lib/toast.ts`, D-018); static legal pages removed. The admin challenge table now shows difficulty as a coloured dot + capitalised label, matching the detail page.

- 2026-12-13: removed the unused static legal pages (Documentation, Terms, Privacy, Cookie) with their routes and nav/footer links (user confirmed). M3E migration is complete for every reachable page; the documented exceptions are the category colour swatches (M3E has no colour picker, D-019), the snackbar's lack of success/error variants (D-018), and AdminFeatureFlags being unrouted.

- 2026-12-13: neutralized the `--m3e-surface*` aliases in `App.css` (the theme tinted every surface green); verified in the browser on `/admin/sessions`. Participant pages migrated to M3E surface/inverse tokens (Profile, Challenges, Leaderboard, Dashboard, VPNAccess): browser audit at desktop width now reports 0 legacy gray/zinc classes and 0 lucide SVGs on all five. The shared user pill moved to `UserMenu.tsx` and is being migrated by the other frontend agent - do not edit `Layout.tsx`/`UserMenu.tsx` concurrently.

- 2026-12-13 (later): found the root cause of the "glassy / invisible menu" look: the app referenced `--m3e-*` role tokens that were never defined. Added a bridge in `App.css` on the `<m3e-theme>` host mapping them to `--md-sys-color-*` (D-016), and restored the solid admin content panel. Admin raw `<button>`s are down to the category colour swatch (M3E has no colour picker), the users row menu is now `M3eMenu`, and the admin pages have no legacy gray/zinc/white classes left. No page imports `@/components/ui/*` any more - the shadcn primitives are only referenced by `App.tsx`'s sonner toast host, and the marketing pages now use `M3eCompat` (they are still slated for deletion).
- 2026-12-13: M3E cleanup pass (this session): lucide icons replaced app-wide by the Material Symbols shim `frontend/src/components/MaterialIcons.tsx` (101 ligatures verified against the bundled font), admin shadcn Input/Badge/Button imports moved to `M3eCompat`, `AdminLayout`/`AdminTeams`/`AdminSubmissions` reworked to M3E tokens, and ~536 lines of gray/zinc/white classes normalized to M3E tokens across 11 admin pages. `AdminImageRegistry.tsx` was mid-edit by the other frontend agent - left untouched. Remaining: raw `<button>`s and legacy colored buttons on AdminChallenges/AdminImageRegistry/AdminNotifications.
- `rlabz-ctf` is on branch `feat/teams-ui` (shared with another frontend
  agent), clean tree. `feat/teams` (teams backend) is PR #25, still a draft.
- The M3E UI migration is done for: all 12 admin pages, the functional
  participant pages (ChallengeDetail, Challenges, Dashboard, Leaderboard,
  Profile, PublicProfile, VPNAccess, LoginPage, ResetPasswordPage,
  CodingArenaView, TerminalComponent), Footer, the landing shell/Navbar/
  Hero/Features/Modules and the shared `M3eCompat` primitives.
- Not needed for the event and therefore left for removal: Documentation,
  Privacy, Terms, Cookie, GenericPage (only the static/marketing pages use
  it), and the marketing pages already slated for deletion (Pricing, AboutUs,
  Blog, Careers, Community).
- `TerminalPage` (`/terminal/:vmId`) is functional: it renders the AttackBox
  terminal full screen and inherits the backend proxy ownership check. Keep it.

- 2026-12-14: backend now provisions the user's VPN peer before spawning a session (D-023); verified on nexus-vm: status has_vpn:false -> /vpn/config 200 -> status vpn_ip 10.8.0.4 -> admin revoke -> peer removed.

## Current task

Euphoria prep (29-30 January 2027, 200+ participants): finish the M3E UI
cleanup, then the multi-node k3s setup on the college's 4 x 32 GB nodes.

## Half-finished work

- Landing sections: `Modules.tsx` is on M3E tokens, `ParallaxDecorations.tsx`
  is purely decorative (no controls). Hero/Features/Navbar are migrated.
- Teams feature: backend complete and verified (17/17 checks), UI pages exist
  (TeamGate, AdminTeams) and were reviewed against the API contract.

## Next up

1. Remove the unused static pages (Documentation, Privacy, Terms, Cookie,
   GenericPage) and their routes, since the event does not need them.
2. Publish the Capstone draft (`Capstone - Bank of Earth`) when the user says.
3. Multi-node k3s on 4 x 32 GB nodes: registries.yaml mirror on every node,
   shared artifact storage, then the 3x load test and the runbook.

## Open questions / blockers

- IT department email still pending: VLAN/subnet, Sophos policy for the event
  VLAN, WiFi AP count. See `~/nexus-private/plan/euphoria-it-request-email.md`.
- Real event host specs: 4 x 32 GB nodes agreed; CPU cores and disk per node
  still unknown.
- College WiFi is unreliable (portal, client isolation) - plan for our own APs.

## Noticed, not touched

- `inspire/` and `.hermes/` are untracked leftovers in the repo root.
- Pre-existing tsc errors (~300 project-wide): untyped shadcn primitives
  (Alert, Accordion, Label, Switch), `import.meta.env` without vite client
  types, AdminNexus dead pricing code.

## Don't redo

- Don't rebuild only the frontend Docker image after a UI change: the running
  container bind-mounts `frontend/dist` from the host. Run `npm run build` in
  `frontend/` from the branch you mean to deploy.
- Don't put Tailwind color/padding classes on an M3E button: they style the
  host while the M3E container renders inside, producing a colored pill inside
  a box (fixed repeatedly: Start Instance, Launch Terminal, Build & Push).
  M3E buttons have only a default slot - no icon slot.
- Don't rely on `--m3e-secondary-container` for a selected state: it is nearly
  invisible in this theme. Use the primary container + primary border/ring.
- Don't use `components/ui/switch.tsx` in typed code (untyped forwardRef);
  use `M3eSwitch`.
- Don't assume the nexus-vm engine has the capacity endpoints - check
  `GET /api/v1/admin/cluster/quotas` first.

## Private share (not in git)

Deployment env, database dumps and the event plans live in `~/nexus-private/`
(chmod 700). Mount or symlink it on another machine before running anything
that needs credentials.
