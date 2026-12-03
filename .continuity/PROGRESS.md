# Progress

_Rewrite this file each session. Don't let it grow forever._

## Last known state

## Handoff 2026-12-04 (read this first)

- Branch: `fix/coding-arena-results`, PR #13 (open, unmerged). Everything this
  session is committed and pushed there.
- Done this session: coding arena result join + per-case verdicts; Judge0-only
  Run with in-flight guard and cache; language set/labels matched to Judge0;
  AttackBox session persistence, TTL bar, extend (last 20 min, 240 cap);
  telemetry-backed admin session report (user names); users API rewritten to
  the admin UI contract; registry inventory API lives in nexus-framework
  (MR !17, separate repo).
- Next task: the admin infra page is built on this branch
  (`frontend/src/pages/admin/AdminInfra.tsx`, route `/admin/infra`, menu entry
  in `AdminLayout.tsx`). Live verification is still pending: `nexus-vm` runs
  an older engine without the quota endpoints, so deploy current
  `nexus-framework` there first (needs sudo) or run a scratch engine.
- `nexus-vm` may be down; `ssh nexus-vm` works when up. Local stack:
  `docker compose up -d` in this repo; backend container must be rebuilt after
  server.py changes (`docker compose build backend && docker compose up -d backend`).
- Known UI-only issues left for the redesign: `Alert` typing errors in
  ChallengeDetail (tsc), detail modal treats `solved_challenges` as a list
  while the API returns a count, lower-case role comparisons in AdminUsers.

2026-12-04: admin infra page (`/admin/infra`) added: runtime config editor
(only changed fields are PUT), ResourceQuota hard-limit editing, LimitRange
container defaults, reconcile trigger, and read-only pods/nodes/network
policies. Frontend `tsc` is clean for the new files and `vite build` passes;
live checks wait for a nexus engine build that has the capacity endpoints.

2026-12-03: admin session report now comes from engine telemetry
(`/admin/nexus/session-report`, `/admin/nexus/telemetry`) instead of the
legacy `nexus_usage` table; the History tab is wired to it and no longer
shows invented costs or "now minus start" durations.

2026-12-03: AttackBox TTL is visible in the terminal view (bar + countdown,
red under 5 min), with a one-time warning and an Extend +30m action backed by
`POST /api/attackbox/sessions/{id}/extend`. Extend is gated server-side to the
last 20 minutes and capped at 240 minutes total; `_parse_ts` handles the
engine's nanosecond timestamps. Verified against a live engine.

2026-12-03: AttackBox session persistence on `fix/coding-arena-results`:
`/api/attackbox/sessions/current` returns status/expires_at/pod_ip, and
ChallengeDetail restores and reattaches the session on mount (survives reload,
tab close, logout/login), polls it, counts down, and detaches instead of
destroying on terminal close. Verified against a live engine on nexus-vm.

2026-12-02: `fix/coding-arena-results` (PR #13, unmerged) fixes the result
join (by id, not index) and the always-failed sample cards, adds per-case
verdicts on submit, hardens the admin coding form, and documents authoring.
Run is now Judge0-only (pod path and evaluate_in_nexus_pod removed), with a
per-user in-flight guard and a 60s result cache; coding challenges no longer
get a lab environment unless the author enables one, and the arena console no
longer mounts a pod terminal. Measured ~11 cases/sec
on this host with COUNT=4. D-008: no debugger in coding envs; host specs to be
recommended after a full-stack load test, not guessed.

2026-12-02: `fix/admin-capacity-and-body-import` (PR #12, MERGED `2a70dec`)
fixed a startup breakage on main (`Body` used but never imported, so the
backend could not import at all) and added BFF proxies for the nexus capacity
APIs. Backend suite: 14 passed.

2026-12-01:
- `main` is at `3816892` with **PR `#6`**, **PR `#7`**, **PR `#8`**, **PR `#9`**, and **PR `#10`** all **MERGED**:
  - **PR `#7`**: dark AttackBox terminal (`#09090b`, ASCII prefixes, no emojis) + WireGuard QR panel + `/api/vpn/test-connection`.
  - **PR `#8`**: `deploy/schema.sql` (pure DDL), `deploy/.env.example`, `deploy/e2e-verify.sh`, parameterized `docker-compose.yml`, `127.0.0.1:8081` fallback.
  - **PR `#9`**: `VPNAccess.tsx` + `/api/vpn/test-connection` show exact `handshake_age_seconds` (`RECENT HANDSHAKE`, `Xs ago (3m window)`).
  - **PR `#10`**: app-plane admin APIs (`/admin/users`, `suspend`/`unsuspend` with Nexus session+VPN cascade, `role`, `reset-password`, challenge `visibility` & Nexus `sync`, `/admin/event/freeze`, `/admin/judge0/health`, `/admin/audit-logs`), thin `/api/admin/nexus/*` BFF proxies, and wired `AdminNexus.tsx` `Settings -> Resource Limits` (`Save Settings` -> `PUT /api/admin/nexus/config`).
- Local Fedora host has gitignored `.env` pointing `NEXUS_ENGINE_URL` and `VITE_NEXUS_URL` at `http://192.168.122.125:8081` (`nexus-vm`).
- Live verified earlier: AttackBox dark terminal + `ping 10.42.0.7`, WireGuard `.conf` download + QR code + `Regenerate` + `wg-quick up` + `ping 10.42.0.7`.

## Current task

- Goal: rebuild containers from `3816892`, run E2E + admin API verification, then move to the Euphoria UI/theme rewrite, 3x load test, and final runbook.
- In scope (files/dirs): `.continuity/PROGRESS.md`, `deploy/e2e-verify.sh`, `frontend/` (upcoming UI rewrite).
- Out of scope: in-app React/FastAPI BI analytics dashboard (deferred post-event per Neon review; use offline Python + DuckDB).
- Done when: `3816892` containers pass `deploy/e2e-verify.sh` + admin API checks, UI rewrite is complete, 3x load test passes, and runbook + post-event report script are ready.

## Next up

0. Admin infra page (requested 2026-12-04, not started): a plain page that
   drives the nexus admin APIs already proxied by the web backend:
   GET /api/admin/nexus/config + PUT (limits, spawns_paused, max sessions),
   GET /api/admin/nexus/cluster/quotas + PUT quotas/{name} and
   limitrange/{name}, POST /api/admin/nexus/reconcile,
   GET /api/admin/nexus/cluster/{pods,nodes,network-policies}.
   Route + menu entry needed in AdminLayout. Verify against nexus-vm only
   after its engine runs a build with the quota endpoints (needs sudo).
1. Rebuild `rlabz-ctf` `backend` & `frontend` from `3816892` and run `deploy/e2e-verify.sh` + smoke-test the new admin APIs and `AdminNexus.tsx` Settings.
2. Event-theme UI/UX rewrite for Euphoria (`frontend/`), including fixing `10.8.0.0/22` topology display in `VPNAccess.tsx`.
3. 3x peak load test (once real event host specs are known) and final event runbook + offline DuckDB/Python report script.

## Open questions / blockers

- Real event host specs and Judge0 placement (same host vs. separate) are still open in `~/nexus-private/plan/nexus-euphoria-event-plan.md`.
- Note: Fedora host `postgresql.service` binds `:5432` on boot (`sudo ports kill 5432` needed before `docker compose up -d`).

## Private share (not in git)

This repo has no runtime secrets. Deployment env, database dumps and the event
plan live in `~/nexus-private/` (chmod 700), referenced from there rather than
committed. On another machine, mount or symlink that directory before running
anything that needs credentials.
